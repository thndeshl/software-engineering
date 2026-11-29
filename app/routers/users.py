from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.user import User

router = APIRouter(prefix="/api/users", tags=["users"])


class UserMeResponse(BaseModel):
    id: int
    email: str
    nickname: str
    theme_setting: str

    model_config = {"from_attributes": True}


class UserSettingsUpdate(BaseModel):
    theme_setting: str = Field(..., min_length=1, max_length=50)


@router.get("/me", response_model=UserMeResponse)
def read_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me/settings", response_model=UserMeResponse)
def update_my_settings(
    payload: UserSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    current_user.theme_setting = payload.theme_setting.strip()
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user