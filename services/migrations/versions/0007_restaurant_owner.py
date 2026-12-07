"""Enforce one active owner per restaurant.

Revision: 0007_restaurant_owner
Revises: 0006_money_cents
"""

import sqlalchemy as sa
from alembic import context, op

revision = "0007_restaurant_owner"
down_revision = "0006_money_cents"
branch_labels = None
depends_on = None

INDEX = "uq_users_active_owner_per_restaurant"


def upgrade():
    active_owner = sa.text("role = 'owner' AND active")
    op.create_index(
        INDEX,
        "users",
        ["restaurant_id"],
        unique=True,
        postgresql_where=active_owner,
        sqlite_where=active_owner,
    )


def downgrade():
    if context.is_offline_mode():
        raise RuntimeError("El downgrade de propietarios requiere comprobar las cuentas en la base activa")

    connection = op.get_bind()
    if connection.dialect.name == "postgresql":
        connection.exec_driver_sql("LOCK TABLE users IN ACCESS EXCLUSIVE MODE")
    elif not connection.connection.dbapi_connection.in_transaction:
        connection.exec_driver_sql("BEGIN IMMEDIATE")

    if connection.scalar(sa.text("SELECT 1 FROM users WHERE role = 'owner' LIMIT 1")):
        raise RuntimeError("Downgrade bloqueado: existen cuentas Propietario, activas o desactivadas")
    op.drop_index(INDEX, table_name="users")
