from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, String, Text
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


class TableControl(Base):
    __tablename__ = "floor_table_controls"
    __table_args__ = (
        ForeignKeyConstraint(
            ["restaurant_id", "table_id"],
            ["restaurant_tables.restaurant_id", "restaurant_tables.id"],
            name="fk_floor_control_table",
        ),
        CheckConstraint("revision >= 1", name="floor_control_revision_positive"),
        CheckConstraint(
            "availability IN ('ready', 'cleaning', 'blocked')", name="floor_control_availability"
        ),
    )
    table_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(String(36), index=True)
    availability: Mapped[str] = mapped_column(String(16), default="ready")
    reason: Mapped[str] = mapped_column(Text, default="")
    assigned_waiter_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"))
    revision: Mapped[int] = mapped_column(default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str] = mapped_column(ForeignKey("users.id"))


class MealProgress(Base):
    """Staff observation scoped to a visit, never an inference or payment state."""

    __tablename__ = "floor_meal_progress"
    __table_args__ = (
        CheckConstraint("phase IN ('unknown', 'dining', 'finishing')", name="floor_meal_phase"),
        CheckConstraint("revision >= 1", name="floor_meal_revision"),
    )
    visit_id: Mapped[str] = mapped_column(ForeignKey("table_visits.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    phase: Mapped[str] = mapped_column(String(16))
    revision: Mapped[int] = mapped_column(default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str] = mapped_column(ForeignKey("users.id"))


class PlaceObservation(Base):
    __tablename__ = "floor_place_observations"
    __table_args__ = (CheckConstraint("revision >= 1", name="floor_places_revision"),)
    visit_id: Mapped[str] = mapped_column(ForeignKey("table_visits.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    document_json: Mapped[str] = mapped_column(Text)
    revision: Mapped[int] = mapped_column(default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
