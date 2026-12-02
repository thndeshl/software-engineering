
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.memo import Memo
from app.models.document import Document
from app.models.user import User

router = APIRouter(prefix="/api/memos", tags=["Memo Search"])


@router.get("/search")
def search_memos(
    q: str = Query(..., min_length=1),
    document_id: int = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    keyword = q.strip()

    if not keyword:
        raise HTTPException(status_code=400, detail="검색어를 입력해주세요.")

    query = (
        db.query(Memo, Document)
        .join(Document, Memo.document_id == Document.id)
        .filter(
            Memo.user_id == current_user.id,
            Document.user_id == current_user.id,
            Memo.content_text.contains(keyword)
        )
    )

    if document_id is not None:
        query = query.filter(Memo.document_id == document_id)

    results = query.order_by(
        Memo.updated_at.desc()
    ).limit(50).all()

    return {
        "results": [
            {
                "memo_id": memo.id,
                "document_id": document.id,
                "document_title": document.title,
                "page_no": memo.page_no,
                "content": memo.content_text[:200],
                "snippet": memo.content_text[:200]
            }
            for memo, document in results
        ],
        "total": len(results)
    }
