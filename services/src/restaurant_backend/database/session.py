from pathlib import Path

from sqlalchemy import create_engine, event, false, select, union_all
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


class Database:
    def __init__(self, url: str, *, production: bool = False):
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url.removeprefix("postgres://")
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
        options = {"pool_pre_ping": True, "hide_parameters": True}
        if production and url.startswith("postgresql+psycopg://"):
            options.update(connect_args={"connect_timeout": 3}, pool_timeout=2)
        if url.startswith("sqlite"):
            options["connect_args"] = {"check_same_thread": False, "timeout": 30}
            if ":memory:" in url:
                options["poolclass"] = StaticPool
            else:
                Path(url.removeprefix("sqlite:///")).parent.mkdir(parents=True, exist_ok=True)
        self.engine = create_engine(url, **options)
        if self.engine.dialect.name == "sqlite":

            @event.listens_for(self.engine, "connect")
            def configure(connection, _):
                connection.execute("PRAGMA foreign_keys=ON")
                connection.execute("PRAGMA busy_timeout=30000")

        self.sessions = sessionmaker(self.engine, expire_on_commit=False)

    def has_schema(self, tables) -> bool:
        # Resolve mapped tables and columns without reading application rows.
        probe = union_all(
            select(1),
            *(select(1).select_from(select(table).subquery()).where(false()) for table in tables),
        )
        try:
            with self.engine.connect() as connection:
                if connection.dialect.name == "postgresql":
                    connection.exec_driver_sql("SET LOCAL statement_timeout = '1500ms'")
                connection.execute(probe).scalar_one()
        except SQLAlchemyError:
            return False
        return True
