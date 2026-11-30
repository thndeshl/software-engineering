from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Index
from sqlalchemy.sql import func
from app.database import Base


class Memo(Base):
    __tablename__ = "memos"
    # 페이지별 조회용 인덱스 (md 6-2)
    __table_args__ = (Index("ix_memos_document_page", "document_id", "page_no"),)

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    # 문서를 지우면 메모도 DB에서 함께 지워진다
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    page_no = Column(Integer, nullable=False)                    # 1부터
    side = Column(String(5), nullable=False, default="right")    # "left" | "right"
    sort_order = Column(Integer, nullable=False, default=0)      # 슬롯 안 순서
    content = Column(Text, nullable=False, default="")           # 서식 포함 HTML (허용 태그만)
    content_text = Column(Text, nullable=False, default="")      # 서식 뺀 글자 (검색 대상)
    bg_color = Column(String(20), nullable=False, default="yellow")
    font_family = Column(String(50), nullable=True)
    font_size = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
