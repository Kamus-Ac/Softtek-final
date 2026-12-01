"""vision_devices

Revision: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index(
        "uq_table_restaurant_id",
        "restaurant_tables",
        ["restaurant_id", "id"],
        unique=True,
    )
    op.create_table(
        "vision_devices",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("restaurant_id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
        sa.UniqueConstraint("restaurant_id", "id", name="uq_vision_device_restaurant_id"),
    )
    with op.batch_alter_table("vision_devices", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_vision_devices_restaurant_id"),
            ["restaurant_id"],
            unique=False,
        )

    op.create_table(
        "vision_receipts",
        sa.Column("restaurant_id", sa.String(length=36), nullable=False),
        sa.Column("event_id", sa.String(length=36), nullable=False),
        sa.Column("device_id", sa.String(length=36), nullable=False),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
        sa.Column("response_json", sa.Text(), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["restaurant_id", "device_id"],
            ["vision_devices.restaurant_id", "vision_devices.id"],
            name="fk_vision_receipt_device",
        ),
        sa.PrimaryKeyConstraint("restaurant_id", "event_id"),
    )

    op.create_table(
        "vision_tracking",
        sa.Column("restaurant_id", sa.String(length=36), nullable=False),
        sa.Column("table_id", sa.String(length=36), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("analysis_id", sa.String(length=36), nullable=False),
        sa.Column("device_id", sa.String(length=36), nullable=False),
        sa.Column("alert_id", sa.String(length=36), nullable=True),
        sa.Column("previous_status", sa.String(length=32), nullable=True),
        sa.ForeignKeyConstraint(
            ["restaurant_id", "table_id"],
            ["restaurant_tables.restaurant_id", "restaurant_tables.id"],
            name="fk_vision_tracking_table",
        ),
        sa.ForeignKeyConstraint(
            ["restaurant_id", "device_id"],
            ["vision_devices.restaurant_id", "vision_devices.id"],
            name="fk_vision_tracking_device",
        ),
        sa.PrimaryKeyConstraint("restaurant_id", "table_id"),
    )


def downgrade():
    op.drop_table("vision_tracking")
    op.drop_table("vision_receipts")
    with op.batch_alter_table("vision_devices", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_vision_devices_restaurant_id"))
    op.drop_table("vision_devices")
    op.drop_index("uq_table_restaurant_id", table_name="restaurant_tables")
