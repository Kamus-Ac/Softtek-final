"""Order revisions, append-only status events and idempotent request receipts."""

import sqlalchemy as sa
from alembic import op

revision = "ordering_0009"
down_revision = "ordering_0008"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "ordering_order_state",
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("table_visits.id"), nullable=True),
        sa.CheckConstraint("revision >= 0", name="ordering_order_revision"),
    )
    op.create_index("ix_ordering_order_state_restaurant_id", "ordering_order_state", ["restaurant_id"])
    op.create_table(
        "ordering_order_events",
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), primary_key=True),
        sa.Column("revision", sa.Integer(), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("from_status", sa.String(32), nullable=True),
        sa.Column("to_status", sa.String(32), nullable=False),
        sa.Column("actor_id", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("actor_name", sa.String(200), nullable=False),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("revision >= 1", name="ordering_event_revision"),
    )
    op.create_index("ix_ordering_order_events_restaurant_id", "ordering_order_events", ["restaurant_id"])
    op.create_table(
        "ordering_requests",
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), primary_key=True),
        sa.Column("request_id", sa.String(36), primary_key=True),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("actor_id", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("payload_hash", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("ordering_requests")
    op.drop_index("ix_ordering_order_events_restaurant_id", table_name="ordering_order_events")
    op.drop_table("ordering_order_events")
    op.drop_index("ix_ordering_order_state_restaurant_id", table_name="ordering_order_state")
    op.drop_table("ordering_order_state")
