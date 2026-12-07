from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import Base


class ProductStock(Base):
    __tablename__ = "inventory_product_stock"
    __table_args__ = (
        CheckConstraint("quantity >= 0", name="inventory_stock_nonnegative"),
        CheckConstraint("low_threshold >= 0", name="inventory_threshold_nonnegative"),
    )
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    tracked: Mapped[bool] = mapped_column(Boolean, default=True)
    quantity: Mapped[int] = mapped_column(Integer, default=0)
    low_threshold: Mapped[int] = mapped_column(Integer, default=5)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_by: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"))
