"""Staff-confirmed meal progress, isolated within the floor module."""

import sqlalchemy as sa
from alembic import op

revision = "floor_0006"
down_revision = "0007_restaurant_owner"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "floor_meal_progress",
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("table_visits.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("phase", sa.String(16), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.CheckConstraint("phase IN ('unknown', 'dining', 'finishing')", name="floor_meal_phase"),
        sa.CheckConstraint("revision >= 1", name="floor_meal_revision"),
    )
    op.create_index("ix_floor_meal_progress_restaurant_id", "floor_meal_progress", ["restaurant_id"])


def downgrade():
    op.drop_index("ix_floor_meal_progress_restaurant_id", table_name="floor_meal_progress")
    op.drop_table("floor_meal_progress")
