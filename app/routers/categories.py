from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.category import Category
from app.models.document import Document
from app.models.user import User
from app.schemas.category import CategoryCreate

router = APIRouter(prefix="/api/categories", tags=["Categories"])


# 카테고리 목록 조회
@router.get("")
def get_categories(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    categories = db.query(Category).filter(
        Category.user_id == current_user.id
    ).order_by(Category.created_at.desc()).all()

    return {
        "categories": [
            {
                "id": category.id,
                "name": category.name,
                "created_at": category.created_at
            }
            for category in categories
        ],
        "total": len(categories)
    }


# 카테고리 생성
@router.post("")
def create_category(
    data: CategoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    name = data.name.strip()

    if not name:
        raise HTTPException(
            status_code=400,
            detail="카테고리 이름을 입력해주세요."
        )

    existing = db.query(Category).filter(
        Category.user_id == current_user.id,
        Category.name == name
    ).first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="이미 존재하는 카테고리입니다."
        )

    category = Category(
        user_id=current_user.id,
        name=name
    )

    db.add(category)
    db.commit()
    db.refresh(category)

    return {
        "message": "카테고리가 생성되었습니다.",
        "id": category.id,
        "name": category.name
    }


# 카테고리 삭제
@router.delete("/{category_id}")
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    category = db.query(Category).filter(
        Category.id == category_id,
        Category.user_id == current_user.id
    ).first()

    if not category:
        raise HTTPException(
            status_code=404,
            detail="카테고리를 찾을 수 없습니다."
        )

    try:
        # 해당 카테고리에 속한 문서는 미분류 상태로 변경
        db.query(Document).filter(
            Document.category_id == category_id,
            Document.user_id == current_user.id
        ).update(
            {"category_id": None},
            synchronize_session=False
        )

        db.delete(category)
        db.commit()

        return {
            "message": "카테고리가 삭제되었습니다."
        }

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="카테고리 삭제에 실패했습니다."
        )