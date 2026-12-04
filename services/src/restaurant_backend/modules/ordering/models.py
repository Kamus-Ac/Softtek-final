from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import Base


class ProductOptions(Base):
    __tablename__ = "ordering_product_options"
    __table_args__ = (CheckConstraint("revision >= 1", name="ordering_options_revision"),)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    revision: Mapped[int] = mapped_column(default=1)
    document_json: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"))


class OrderLineDetails(Base):
    __tablename__ = "ordering_line_details"
    order_item_id: Mapped[str] = mapped_column(ForeignKey("order_items.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    document_json: Mapped[str] = mapped_column(Text)
