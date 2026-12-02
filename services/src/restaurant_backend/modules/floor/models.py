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


class VisitDetails(Base):
    __tablename__ = "floor_visit_details"
    __table_args__ = (
        CheckConstraint(
            "guest_count IS NULL OR (guest_count >= 0 AND guest_count <= 30)", name="floor_guest_range"
        ),
    )

    visit_id: Mapped[str] = mapped_column(ForeignKey("table_visits.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    guest_count: Mapped[int | None]
    source: Mapped[str] = mapped_column(String(20))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
