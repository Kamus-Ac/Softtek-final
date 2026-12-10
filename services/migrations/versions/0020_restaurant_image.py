"""Foto de portada del restaurante para Zomak-Go (tarjetas, banners y perfil)."""

import sqlalchemy as sa
from alembic import op

revision = "publica_0020"
down_revision = "vision_0019"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "restaurant_images",
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), primary_key=True),
        sa.Column("url", sa.String(500), nullable=False),
    )


def downgrade():
    op.drop_table("restaurant_images")
