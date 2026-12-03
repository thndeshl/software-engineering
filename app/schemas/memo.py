from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

# 화면(memo.js)의 선택지와 같아야 한다
Side = Literal["left", "right"]
BgColor = Literal["yellow", "mint", "white", "pink", "sky"]
FontFamily = Literal["sans", "serif", "mono"]

MAX_CONTENT_LENGTH = 20000


class MemoCreate(BaseModel):
    page_no: int = Field(ge=1)
    side: Side = "right"
    content: str = Field(default="", max_length=MAX_CONTENT_LENGTH)
    bg_color: BgColor = "yellow"
    font_family: Optional[FontFamily] = None
    font_size: Optional[int] = Field(default=None, ge=10, le=32)


class MemoUpdate(BaseModel):
    """보낸 칸만 바꾼다."""
    content: Optional[str] = Field(default=None, max_length=MAX_CONTENT_LENGTH)
    bg_color: Optional[BgColor] = None
    font_family: Optional[FontFamily] = None
    font_size: Optional[int] = Field(default=None, ge=10, le=32)


class MemoOrder(BaseModel):
    """드래그로 옮긴 뒤 한 칸(페이지·쪽)의 메모 순서."""
    page_no: int = Field(ge=1)
    side: Side
    memo_ids: list[int] = Field(min_length=1, max_length=500)


class MemoResponse(BaseModel):
    id: int
    document_id: int
    page_no: int
    side: str
    sort_order: int
    content: str
    content_text: str
    bg_color: str
    font_family: Optional[str] = None
    font_size: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
