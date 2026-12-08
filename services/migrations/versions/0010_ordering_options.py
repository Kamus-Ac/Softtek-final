"""Catalog options and immutable per-line preparation snapshots."""

import sqlalchemy as sa
from alembic import op

revision = "ordering_0008"
down_revision = "floor_0007"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "ordering_product_options",
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.CheckConstraint("revision >= 1", name="ordering_options_revision"),
    )
    op.create_index(
        "ix_ordering_product_options_restaurant_id", "ordering_product_options", ["restaurant_id"]
    )
    op.create_table(
        "ordering_line_details",
        sa.Column("order_item_id", sa.String(36), sa.ForeignKey("order_items.id"), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), sa.ForeignKey("restaurants.id"), nullable=False),
        sa.Column("document_json", sa.Text(), nullable=False),
    )
    op.create_index("ix_ordering_line_details_restaurant_id", "ordering_line_details", ["restaurant_id"])


def downgrade():
    op.drop_index("ix_ordering_line_details_restaurant_id", table_name="ordering_line_details")
    op.drop_table("ordering_line_details")
    op.drop_index("ix_ordering_product_options_restaurant_id", table_name="ordering_product_options")
    op.drop_table("ordering_product_options")
