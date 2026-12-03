"""Floor controls isolated from legacy table status.

Revision: floor_0005
Revises: floor_0004
"""

import sqlalchemy as sa
from alembic import op

revision = "floor_0005"
down_revision = "floor_0004"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "floor_table_controls",
        sa.Column("table_id", sa.String(36), primary_key=True),
        sa.Column("restaurant_id", sa.String(36), nullable=False),
        sa.Column("availability", sa.String(16), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("assigned_waiter_id", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_by", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.ForeignKeyConstraint(
            ["restaurant_id", "table_id"],
            ["restaurant_tables.restaurant_id", "restaurant_tables.id"],
            name="fk_floor_control_table",
        ),
        sa.CheckConstraint("revision >= 1", name="floor_control_revision_positive"),
        sa.CheckConstraint(
            "availability IN ('ready', 'cleaning', 'blocked')", name="floor_control_availability"
        ),
    )
    op.create_index("ix_floor_table_controls_restaurant_id", "floor_table_controls", ["restaurant_id"])


def downgrade():
    op.drop_index("ix_floor_table_controls_restaurant_id", table_name="floor_table_controls")
    op.drop_table("floor_table_controls")
