"""Preserve the SQLite integer range for monetary amounts on PostgreSQL.

Revision: 0006_money_cents
Revises: floor_0005
"""

import sqlalchemy as sa
from alembic import op

revision = "0006_money_cents"
down_revision = "floor_0005"
branch_labels = None
depends_on = None

MONEY_COLUMNS = (
    ("products", "price_cents"),
    ("orders", "total_cents"),
    ("order_items", "price_cents"),
)


def upgrade():
    if op.get_context().dialect.name == "postgresql":
        for table, column in MONEY_COLUMNS:
            op.alter_column(table, column, existing_type=sa.Integer(), type_=sa.BigInteger())


def downgrade():
    if op.get_context().dialect.name == "postgresql":
        for table, column in reversed(MONEY_COLUMNS):
            op.alter_column(table, column, existing_type=sa.BigInteger(), type_=sa.Integer())
