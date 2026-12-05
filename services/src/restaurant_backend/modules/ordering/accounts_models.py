"""Additive bill grouping: commercial quantities remain in the original order."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import Base, new_id


class AccountLayout(Base):
    __tablename__ = "ordering_account_layouts"
    __table_args__ = (CheckConstraint("revision >= 1", name="ordering_account_revision"),)
    visit_id: Mapped[str] = mapped_column(ForeignKey("table_visits.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    revision: Mapped[int] = mapped_column(default=1)
    document_json: Mapped[str] = mapped_column(Text)


class AccountEvent(Base):
    __tablename__ = "ordering_account_events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    visit_id: Mapped[str] = mapped_column(ForeignKey("table_visits.id"), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(200))
    reason: Mapped[str] = mapped_column(String(500))
    document_json: Mapped[str] = mapped_column(Text)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
