"""Append-only demo payments, linked refunds and retry receipts."""

import sqlalchemy as sa
from alembic import op

revision = "ordering_0011"
down_revision = "ordering_0010"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "ordering_account_payments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("table_visits.id"), nullable=False),
        sa.Column("account_id", sa.String(40), nullable=False),
        sa.Column("account_label", sa.String(80), nullable=False),
        sa.Column("amount_cents", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), nullable=False),
        sa.Column("method", sa.String(16), nullable=False),
        sa.Column("refunded_payment_id", sa.String(36), sa.ForeignKey("ordering_account_payments.id")),
        sa.Column("actor_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("actor_name", sa.String(200), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("amount_cents != 0", name="ordering_payment_nonzero"),
        sa.CheckConstraint("method IN ('cash', 'card', 'transfer')", name="ordering_payment_method"),
        sa.CheckConstraint(
            "(amount_cents > 0 AND refunded_payment_id IS NULL) OR (amount_cents < 0 AND refunded_payment_id IS NOT NULL)",
            name="ordering_payment_direction",
        ),
    )
    op.create_index(
        "ix_ordering_account_payments_restaurant_id", "ordering_account_payments", ["restaurant_id"]
    )
    op.create_index("ix_ordering_account_payments_visit_id", "ordering_account_payments", ["visit_id"])
    op.create_table(
        "ordering_payment_requests",
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), primary_key=True),
        sa.Column("request_id", sa.String(36), primary_key=True),
        sa.Column("actor_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("payload_hash", sa.String(64), nullable=False),
        sa.Column("result_json", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("ordering_payment_requests")
    op.drop_table("ordering_account_payments")
