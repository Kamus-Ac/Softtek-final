"""Visit data owned by the floor module.

Revision: floor_0004
Revises: floor_0003
"""

import sqlalchemy as sa
from alembic import op

revision = "floor_0004"
down_revision = "floor_0003"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "floor_visit_details",
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("table_visits.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("guest_count", sa.Integer(), nullable=True),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.CheckConstraint(
            "guest_count IS NULL OR (guest_count >= 0 AND guest_count <= 30)", name="floor_guest_range"
        ),
    )
    op.create_index("ix_floor_visit_details_restaurant_id", "floor_visit_details", ["restaurant_id"])


def downgrade():
    op.drop_index("ix_floor_visit_details_restaurant_id", table_name="floor_visit_details")
    op.drop_table("floor_visit_details")
