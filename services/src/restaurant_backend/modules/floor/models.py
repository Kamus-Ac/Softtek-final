from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import Base


class FloorLayout(Base):
    __tablename__ = "floor_layouts"
    __table_args__ = (CheckConstraint("revision >= 1", name="floor_layout_revision_positive"),)

    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), primary_key=True)
    revision: Mapped[int] = mapped_column(default=1)
    document_json: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"))
