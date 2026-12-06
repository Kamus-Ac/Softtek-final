from datetime import datetime
from uuid import uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import Base


class KitchenLineState(Base):
    __tablename__ = "kitchen_line_state"
    __table_args__ = (
        CheckConstraint(
            "preparing >= 0 AND ready >= 0 AND served >= 0 AND preparing + ready + served <= 2147483647",
            name="kitchen_line_counts",
        ),
    )
    item_id: Mapped[str] = mapped_column(ForeignKey("order_items.id"), primary_key=True)
    component_id: Mapped[str] = mapped_column(String(50), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    preparing: Mapped[int] = mapped_column(default=0)
    ready: Mapped[int] = mapped_column(default=0)
    served: Mapped[int] = mapped_column(default=0)
    station_label: Mapped[str | None] = mapped_column(String(60))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ready_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    served_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class KitchenActionEvent(Base):
    __tablename__ = "kitchen_action_events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    item_id: Mapped[str] = mapped_column(ForeignKey("order_items.id"))
    component_id: Mapped[str] = mapped_column(String(50))
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(200))
    order_revision: Mapped[int] = mapped_column()
    action: Mapped[str] = mapped_column(String(32))
    quantity: Mapped[int] = mapped_column()
    reason: Mapped[str] = mapped_column(String(500))
    before_json: Mapped[str] = mapped_column(Text)
    after_json: Mapped[str] = mapped_column(Text)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
