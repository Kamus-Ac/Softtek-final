"""Quantity-preserving kitchen production and append-only actions."""

import sqlalchemy as sa
from alembic import op

revision = "kitchen_0013"
down_revision = "kitchen_0012"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "kitchen_line_state",
        sa.Column("item_id", sa.String(36), sa.ForeignKey("order_items.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("component_id", sa.String(50), primary_key=True),
        sa.Column("preparing", sa.Integer(), nullable=False),
        sa.Column("ready", sa.Integer(), nullable=False),
        sa.Column("served", sa.Integer(), nullable=False),
        sa.Column("station_label", sa.String(60)),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "preparing >= 0 AND ready >= 0 AND served >= 0 AND preparing + ready + served <= 2147483647",
            name="kitchen_line_counts",
        ),
    )
    op.create_index("ix_kitchen_line_state_restaurant_id", "kitchen_line_state", ["restaurant_id"])
    op.create_index("ix_kitchen_line_state_order_id", "kitchen_line_state", ["order_id"])
    op.create_table(
        "kitchen_action_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("item_id", sa.String(36), sa.ForeignKey("order_items.id"), nullable=False),
        sa.Column("component_id", sa.String(50), nullable=False),
        sa.Column("actor_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("order_revision", sa.Integer(), nullable=False),
        sa.Column("actor_name", sa.String(200), nullable=False),
        sa.Column("action", sa.String(32), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("before_json", sa.Text(), nullable=False),
        sa.Column("after_json", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_kitchen_action_events_restaurant_id", "kitchen_action_events", ["restaurant_id"])
    op.create_index("ix_kitchen_action_events_order_id", "kitchen_action_events", ["order_id"])


def downgrade():
    op.drop_table("kitchen_action_events")
    op.drop_table("kitchen_line_state")
