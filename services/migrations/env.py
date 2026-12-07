from alembic import context

from restaurant_backend.core.config import Settings
from restaurant_backend.database.models import Base
from restaurant_backend.database.session import Database
from restaurant_backend.modules.floor import models as floor_models  # noqa: F401
from restaurant_backend.modules.inventory import models as inventory_models  # noqa: F401
from restaurant_backend.modules.kitchen import models as kitchen_models  # noqa: F401
from restaurant_backend.modules.kitchen import production_models  # noqa: F401
from restaurant_backend.modules.ordering import (
    accounts_models,  # noqa: F401
    payments_models,  # noqa: F401
)
from restaurant_backend.modules.ordering import models as ordering_models  # noqa: F401

target_metadata = Base.metadata


def run_migrations_offline():
    context.configure(
        url=Settings().database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online():
    database = Database(Settings().database_url)
    with database.engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            render_as_batch=connection.dialect.name == "sqlite",
        )
        with context.begin_transaction():
            context.run_migrations()
    database.engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
