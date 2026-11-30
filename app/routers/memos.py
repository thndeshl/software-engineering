from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.memo_html import clean_memo_html
from app.models.document import Document
from app.models.memo import Memo
from app.models.user import User
from app.schemas.memo import MemoCreate, MemoResponse, MemoUpdate

# 주소는 md 6-3. GET /api/memos/{id}는 만들지 않는다 (B의 GET /api/memos/search와 겹치지 않게)
router = APIRouter(prefix="/api", tags=["Memos"])


def _get_my_document(db: Session, document_id: int, user: User) -> Document:
    document = db.query(Document).filter(
        Document.id == document_id,
        Document.user_id == user.id,
    ).first()
    if not document:
        raise HTTPException(status_code=404, detail="문서를 찾을 수 없습니다.")
    return document


def _get_my_memo(db: Session, memo_id: int, user: User) -> Memo:
    memo = db.query(Memo).filter(Memo.id == memo_id, Memo.user_id == user.id).first()
    if not memo:
        raise HTTPException(status_code=404, detail="메모를 찾을 수 없습니다.")
    return memo


# 메모 목록: page가 없으면 문서 전체 (C의 pudin:pagesready에서 한 번에 불러옴)
@router.get("/documents/{document_id}/memos", response_model=list[MemoResponse])
def list_memos(
    document_id: int,
    page: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_my_document(db, document_id, current_user)
    query = db.query(Memo).filter(
        Memo.document_id == document_id,
        Memo.user_id == current_user.id,
    )
    if page is not None:
        query = query.filter(Memo.page_no == page)
    side_order = case((Memo.side == "left", 0), else_=1)
    return query.order_by(Memo.page_no, side_order, Memo.sort_order, Memo.id).all()


# 메모 생성: 해당 페이지·쪽(side)의 맨 아래에 붙는다
@router.post(
    "/documents/{document_id}/memos",
    response_model=MemoResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_memo(
    document_id: int,
    payload: MemoCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    document = _get_my_document(db, document_id, current_user)
    if document.total_pages and payload.page_no > document.total_pages:
        raise HTTPException(status_code=400, detail="페이지 번호가 문서 범위를 벗어났습니다.")

    last_order = db.query(func.max(Memo.sort_order)).filter(
        Memo.document_id == document_id,
        Memo.user_id == current_user.id,
        Memo.page_no == payload.page_no,
        Memo.side == payload.side,
    ).scalar()

    content, content_text = clean_memo_html(payload.content)
    memo = Memo(
        document_id=document_id,
        user_id=current_user.id,
        page_no=payload.page_no,
        side=payload.side,
        sort_order=(last_order + 1) if last_order is not None else 0,
        content=content,
        content_text=content_text,
        bg_color=payload.bg_color,
        font_family=payload.font_family,
        font_size=payload.font_size,
    )
    db.add(memo)
    db.commit()
    db.refresh(memo)
    return memo


# 메모 수정: 보낸 칸만 바꾼다
@router.patch("/memos/{memo_id}", response_model=MemoResponse)
def update_memo(
    memo_id: int,
    payload: MemoUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    memo = _get_my_memo(db, memo_id, current_user)
    data = payload.model_dump(exclude_unset=True)

    if "content" in data:
        if data["content"] is None:
            raise HTTPException(status_code=400, detail="content는 비울 수 없습니다. 빈 문자열을 보내세요.")
        memo.content, memo.content_text = clean_memo_html(data["content"])
    if "bg_color" in data:
        if data["bg_color"] is None:
            raise HTTPException(status_code=400, detail="bg_color는 비울 수 없습니다.")
        memo.bg_color = data["bg_color"]
    # 글씨체·크기는 None으로 보내면 기본값으로 되돌린다
    if "font_family" in data:
        memo.font_family = data["font_family"]
    if "font_size" in data:
        memo.font_size = data["font_size"]

    db.commit()
    db.refresh(memo)
    return memo


@router.delete("/memos/{memo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memo(
    memo_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    memo = _get_my_memo(db, memo_id, current_user)
    db.delete(memo)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
