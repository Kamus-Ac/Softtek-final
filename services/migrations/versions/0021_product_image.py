"""Foto por platillo para el menú (Gestión, página digital y Zomak-Go)."""

import sqlalchemy as sa
from alembic import op

revision = "publica_0021"
down_revision = "publica_0020"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "product_images",
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), primary_key=True),
        sa.Column("url", sa.String(500), nullable=False),
    )


def downgrade():
    op.drop_table("product_images")
