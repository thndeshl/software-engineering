from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.sql import func
from app.database import Base


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    category_id = Column(Integer, ForeignKey("categories.id"), nullable=True)

    title = Column(String(255), nullable=False)

    file_path = Column(String(500), nullable=False)

    total_pages = Column(Integer, nullable=False, default=0)

    file_size = Column(Integer, nullable=False)

    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())