import os
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.document import Document
from app.models.user import User
from app.schemas.document import DocumentResponse

router = APIRouter(prefix="/api/documents", tags=["documents"])

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)


def _is_pdf(file: UploadFile, content: bytes) -> bool:
    filename_ok = bool(file.filename and file.filename.lower().endswith(".pdf"))
    header_ok = content.startswith(b"%PDF-")
    return filename_ok and header_ok


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    category: str = Form(default="전체 문서"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    if not content or not _is_pdf(file, content):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PDF 파일만 업로드할 수 있습니다.",
        )

    stored_name = f"{uuid.uuid4().hex}.pdf"
    stored_path = os.path.join(UPLOAD_DIR, stored_name)

    with open(stored_path, "wb") as f:
        f.write(content)

    doc_title = (title or "").strip()
    if not doc_title:
        raw_name = os.path.basename(file.filename or "문서.pdf")
        doc_title = os.path.splitext(raw_name)[0] or "제목 없는 문서"

    doc = Document(
        user_id=current_user.id,
        title=doc_title,
        category=(category or "전체 문서").strip() or "전체 문서",
        file_path=stored_path,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Document).filter(Document.user_id == current_user.id)
    if category and category != "전체 문서":
        query = query.filter(Document.category == category)
    return query.order_by(Document.created_at.desc(), Document.id.desc()).all()


@router.get("/{document_id}/file")
def get_document_file(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="문서를 찾을 수 없습니다.",
        )

    if doc.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="로그인이 필요하거나 권한이 없는 문서입니다.",
        )

    if not os.path.exists(doc.file_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="문서를 찾을 수 없습니다.",
        )

    return FileResponse(
        path=doc.file_path,
        media_type="application/pdf",
        filename=f"{doc.title}.pdf",
    )