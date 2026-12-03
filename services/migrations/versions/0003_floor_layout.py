"""Independent floor layout module.

Revision: floor_0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "floor_0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "floor_layouts",
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), primary_key=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.CheckConstraint("revision >= 1", name="floor_layout_revision_positive"),
    )


def downgrade():
    op.drop_table("floor_layouts")
