import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.document import Document
from app.models.user import User
from app.schemas.document import DocumentResponse, DocumentListResponse

from pypdf import PdfReader
from io import BytesIO


router = APIRouter(prefix="/api/documents", tags=["Documents"])

UPLOAD_DIR = Path("uploads")
UPLOAD_DIR.mkdir(exist_ok=True)

MAX_FILE_SIZE = 20 * 1024 * 1024  # 20MB


# PDF 업로드
@router.post("", response_model=DocumentResponse)
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if not file.filename:
        raise HTTPException(status_code=400, detail="파일명이 없습니다.")

    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="PDF 파일만 업로드할 수 있습니다.")

    content = await file.read()

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="파일 크기는 20MB 이하만 가능합니다.")

    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="올바른 PDF 파일이 아닙니다.")

    try:
        reader = PdfReader(BytesIO(content))

        if reader.is_encrypted:
            raise HTTPException(status_code=400, detail="암호화된 PDF는 업로드할 수 없습니다.")

        total_pages = len(reader.pages)

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(status_code=400, detail="PDF 파일을 읽을 수 없습니다.")

    # 고유한 파일명 생성
    saved_filename = f"{uuid.uuid4().hex}.pdf"
    file_path = UPLOAD_DIR / saved_filename

    # 실제 PDF 파일 저장
    try:
        file_path.write_bytes(content)

        document = Document(
            user_id=current_user.id,
            title=Path(file.filename).stem,
            file_path=str(file_path),
            total_pages=total_pages,
            file_size=len(content)
        )

        db.add(document)
        db.commit()
        db.refresh(document)

        return document

    except Exception:
        db.rollback()

        if file_path.exists():
            file_path.unlink()

        raise HTTPException(status_code=500, detail="문서 저장에 실패했습니다.")


# 내 문서 목록 조회
@router.get("", response_model=DocumentListResponse)
def get_documents(
    category_id: int = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(Document).filter(
        Document.user_id == current_user.id
    )

    if category_id is not None:
        query = query.filter(Document.category_id == category_id)

    documents = query.order_by(Document.uploaded_at.desc()).all()

    return {
        "documents": documents,
        "total": len(documents)
    }


# 특정 문서 정보 조회
@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    document = db.query(Document).filter(
        Document.id == document_id,
        Document.user_id == current_user.id
    ).first()

    if not document:
        raise HTTPException(status_code=404, detail="문서를 찾을 수 없습니다.")

    return document


# PDF 파일 조회
@router.get("/{document_id}/file")
def get_document_file(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    document = db.query(Document).filter(
        Document.id == document_id,
        Document.user_id == current_user.id
    ).first()

    if not document:
        raise HTTPException(status_code=404, detail="문서를 찾을 수 없습니다.")

    file_path = Path(document.file_path)

    if not file_path.exists():
        raise HTTPException(status_code=404, detail="PDF 파일이 존재하지 않습니다.")

    return FileResponse(
        path=file_path,
        media_type="application/pdf",
        filename=document.title + ".pdf"
    )