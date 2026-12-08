"""Actualización de bases PWA creadas antes de integrar infraestructura."""

import pytest
import sqlalchemy as sa
from alembic import command
from test_team import owner_migration_target as owner_migration_target

from restaurant_backend.database.models import ACTIVE_OWNER_INDEX, Product, User
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database


@pytest.mark.parametrize("legacy_revision", ["floor_0006", "kitchen_0014"])
def test_legacy_pwa_upgrade_preserves_data_and_owner_constraint(owner_migration_target, legacy_revision):
    config, url = owner_migration_target
    command.upgrade(config, legacy_revision)
    database = Database(url)
    try:
        # Estas revisiones ya estaban publicadas cuando se insertaron las revisiones
        # de infraestructura antes de floor_0006. Sus bases no tenían este índice.
        with database.engine.begin() as connection:
            connection.exec_driver_sql(f'DROP INDEX "{ACTIVE_OWNER_INDEX}"')
            if connection.dialect.name == "postgresql":
                tables = set(sa.inspect(connection).get_table_names())
                for table, column in (
                    ("products", "price_cents"),
                    ("orders", "total_cents"),
                    ("order_items", "price_cents"),
                    ("ordering_account_payments", "amount_cents"),
                ):
                    if table in tables:
                        connection.exec_driver_sql(
                            f'ALTER TABLE "{table}" ALTER COLUMN "{column}" TYPE INTEGER'
                        )
        with database.sessions.begin() as session:
            seed_demo(session)
            before = session.execute(
                sa.select(User.id, User.role, User.password_hash).order_by(User.id)
            ).all()

        command.upgrade(config, "head")
        assert ACTIVE_OWNER_INDEX in {
            index["name"] for index in sa.inspect(database.engine).get_indexes("users")
        }
        command.check(config)
        with database.sessions.begin() as session:
            assert (
                session.execute(sa.select(User.id, User.role, User.password_hash).order_by(User.id)).all()
                == before
            )
            assert session.get(Product, "p1").price_cents == 12000
            session.add(
                User(
                    restaurant_id="demo",
                    name="Propietario",
                    email="owner@example.test",
                    role="owner",
                    password_hash="fixture-only",
                )
            )
        with pytest.raises(sa.exc.IntegrityError), database.sessions.begin() as session:
            session.add(
                User(
                    restaurant_id="demo",
                    name="Duplicado",
                    email="duplicate@example.test",
                    role="owner",
                    password_hash="fixture-only",
                )
            )

        # Repetir la actualización conserva los datos y el índice ya creado.
        command.upgrade(config, "head")
    finally:
        database.engine.dispose()
