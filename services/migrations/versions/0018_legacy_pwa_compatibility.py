"""Repair infrastructure changes skipped by databases from the original PWA chain.

Infrastructure revisions were inserted before the already published floor_0006.
Databases already at that revision or later do not replay those new ancestors.
"""

import sqlalchemy as sa
from alembic import op

revision = "integration_0018"
down_revision = "inventory_0017"
branch_labels = None
depends_on = None

OWNER_INDEX = "uq_users_active_owner_per_restaurant"
MONEY_COLUMNS = (
    ("products", "price_cents"),
    ("orders", "total_cents"),
    ("order_items", "price_cents"),
    ("ordering_account_payments", "amount_cents"),
)


def upgrade():
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    if OWNER_INDEX not in {index["name"] for index in inspector.get_indexes("users")}:
        active_owner = sa.text("role = 'owner' AND active")
        op.create_index(
            OWNER_INDEX,
            "users",
            ["restaurant_id"],
            unique=True,
            postgresql_where=active_owner,
            sqlite_where=active_owner,
        )
    if connection.dialect.name == "postgresql":
        for table, column in MONEY_COLUMNS:
            existing_type = next(
                item["type"] for item in inspector.get_columns(table) if item["name"] == column
            )
            if not isinstance(existing_type, sa.BigInteger):
                op.alter_column(table, column, existing_type=existing_type, type_=sa.BigInteger())


def downgrade():
    # Keep the schema expected by the revisions now preceding inventory_0017.
    # Their own downgrades remove the owner constraint and monetary columns.
    pass
