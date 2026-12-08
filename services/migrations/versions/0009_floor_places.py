"""Manual visual observations by schematic place in an active visit."""

import sqlalchemy as sa
from alembic import op

revision = "floor_0007"
down_revision = "floor_0006"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "floor_place_observations",
        sa.Column("visit_id", sa.String(36), sa.ForeignKey("table_visits.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.CheckConstraint("revision >= 1", name="floor_places_revision"),
    )
    op.create_index(
        "ix_floor_place_observations_restaurant_id", "floor_place_observations", ["restaurant_id"]
    )


def downgrade():
    op.drop_index("ix_floor_place_observations_restaurant_id", table_name="floor_place_observations")
    op.drop_table("floor_place_observations")
