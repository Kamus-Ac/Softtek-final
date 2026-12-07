"""Bill allocations and their audit snapshots; order quantities stay unchanged."""

import sqlalchemy as sa
from alembic import op

revision = "ordering_0010"
down_revision = "ordering_0009"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "ordering_account_layouts",
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("table_visits.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
        sa.CheckConstraint("revision >= 1", name="ordering_account_revision"),
    )
    op.create_index(
        "ix_ordering_account_layouts_restaurant_id", "ordering_account_layouts", ["restaurant_id"]
    )
    op.create_table(
        "ordering_account_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("table_visits.id"), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("actor_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("actor_name", sa.String(200), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ordering_account_events_restaurant_id", "ordering_account_events", ["restaurant_id"])
    op.create_index("ix_ordering_account_events_visit_id", "ordering_account_events", ["visit_id"])


def downgrade():
    op.drop_table("ordering_account_events")
    op.drop_table("ordering_account_layouts")
