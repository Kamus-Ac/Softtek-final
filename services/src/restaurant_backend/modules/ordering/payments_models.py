from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import MONEY_CENTS, Base, new_id


class AccountPayment(Base):
    __tablename__ = "ordering_account_payments"
    __table_args__ = (
        CheckConstraint("amount_cents != 0", name="ordering_payment_nonzero"),
        CheckConstraint("method IN ('cash', 'card', 'transfer')", name="ordering_payment_method"),
        CheckConstraint(
            "(amount_cents > 0 AND refunded_payment_id IS NULL) OR (amount_cents < 0 AND refunded_payment_id IS NOT NULL)",
            name="ordering_payment_direction",
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    visit_id: Mapped[str] = mapped_column(ForeignKey("table_visits.id"), index=True)
    account_id: Mapped[str] = mapped_column(String(40))
    account_label: Mapped[str] = mapped_column(String(80))
    amount_cents: Mapped[int] = mapped_column(MONEY_CENTS)
    method: Mapped[str] = mapped_column(String(16))
    refunded_payment_id: Mapped[str | None] = mapped_column(ForeignKey("ordering_account_payments.id"))
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(200))
    reason: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PaymentRequest(Base):
    __tablename__ = "ordering_payment_requests"
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), primary_key=True)
    request_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    payload_hash: Mapped[str] = mapped_column(String(64))
    result_json: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
