"""Kitchen declarations captured on sold lines."""

import sqlalchemy as sa
from alembic import op

revision = "kitchen_0012"
down_revision = "ordering_0011"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "kitchen_product_profiles",
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("revision >= 1", name="kitchen_profile_revision"),
    )
    op.create_index(
        "ix_kitchen_product_profiles_restaurant_id", "kitchen_product_profiles", ["restaurant_id"]
    )


def downgrade():
    op.drop_table("kitchen_product_profiles")
