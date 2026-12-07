from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column

from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import Base


class KitchenProfile(Base):
    __tablename__ = "kitchen_product_profiles"
    __table_args__ = (CheckConstraint("revision >= 1", name="kitchen_profile_revision"),)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    revision: Mapped[int] = mapped_column(default=1)
    document_json: Mapped[str] = mapped_column(Text)
    updated_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
