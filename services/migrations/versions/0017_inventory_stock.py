"""Existencias básicas por producto para agotados automáticos."""

import sqlalchemy as sa
from alembic import op

revision = "inventory_0017"
down_revision = "kitchen_0014"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "inventory_product_stock",
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("tracked", sa.Boolean(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("low_threshold", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id")),
        sa.CheckConstraint("quantity >= 0", name="inventory_stock_nonnegative"),
        sa.CheckConstraint("low_threshold >= 0", name="inventory_threshold_nonnegative"),
    )
    op.create_index("ix_inventory_product_stock_restaurant_id", "inventory_product_stock", ["restaurant_id"])


def downgrade():
    op.drop_index("ix_inventory_product_stock_restaurant_id", table_name="inventory_product_stock")
    op.drop_table("inventory_product_stock")
