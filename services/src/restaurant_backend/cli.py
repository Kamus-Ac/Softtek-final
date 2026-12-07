import argparse
import json
import os
import re
import warnings
from getpass import GetPassWarning, getpass
from ipaddress import ip_network
from pathlib import Path
from urllib.request import Request, urlopen

import uvicorn
from alembic import command
from alembic.config import Config
from pydantic import ValidationError
from pydantic_settings import SettingsError
from sqlalchemy.exc import SQLAlchemyError

from restaurant_backend.core.config import SERVICES_ROOT, Settings
from restaurant_backend.core.errors import DomainError
from restaurant_backend.database.provisioning import InitialAdmin, bootstrap_admin, seed_public_demo
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database

APP_ROLE_RE = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def grant_app_role(connection, role):
    """Concede al rol de la API lectura y escritura en las tablas de la app (repetible).

    Equivale al bloque de docs/postgresql-neon.md: sin escritura en alembic_version ni
    permiso para crear objetos. Se ejecuta con el rol propietario tras migrar.
    """
    quoted = '"' + role + '"'
    database = connection.exec_driver_sql("SELECT current_database()").scalar_one()
    connection.exec_driver_sql(f'GRANT CONNECT ON DATABASE "{database}" TO {quoted}')
    connection.exec_driver_sql(f"GRANT USAGE ON SCHEMA public TO {quoted}")
    tables = connection.exec_driver_sql(
        "SELECT tablename FROM pg_catalog.pg_tables "
        "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
    ).scalars()
    for table in tables:
        connection.exec_driver_sql(
            f'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."{table}" TO {quoted}'
        )
    connection.exec_driver_sql(f"REVOKE ALL PRIVILEGES ON TABLE public.alembic_version FROM {quoted}")
    connection.exec_driver_sql(f"GRANT SELECT ON TABLE public.alembic_version TO {quoted}")
    connection.exec_driver_sql(f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {quoted}")


def production_server_options(parser, args):
    if args.reload or args.port is not None:
        parser.error("En producción usa PORT y ejecuta serve sin --port ni --reload")
    try:
        port = int(os.environ.get("PORT", ""))
    except ValueError:
        port = 0
    if not 1 <= port <= 65535:
        parser.error("PORT debe ser un entero entre 1 y 65535 en producción")

    proxies = os.environ.get("FORWARDED_ALLOW_IPS", "").strip()
    if proxies:
        try:
            networks = [ip_network(entry.strip()) for entry in proxies.split(",")]
        except ValueError:
            parser.error("FORWARDED_ALLOW_IPS solo admite IPs o redes CIDR explícitas")
        if any(network.prefixlen == 0 for network in networks):
            parser.error("FORWARDED_ALLOW_IPS no admite redes que confíen en cualquier cliente")
    return {
        "host": "0.0.0.0",
        "port": port,
        "workers": 1,
        "proxy_headers": bool(proxies),
        "forwarded_allow_ips": proxies,
    }


def main():
    parser = argparse.ArgumentParser(description="Backend y visión de Restaurant Platform")
    parser.add_argument(
        "command",
        choices=[
            "serve",
            "migrate",
            "seed-demo",
            "seed-simulation",
            "vision-demo",
            "bootstrap-admin",
            "seed-public-demo",
            "grant-app-role",
        ],
    )
    parser.add_argument("--port", type=int, help="Puerto local (por defecto: 3150)")
    parser.add_argument("--reload", action="store_true")
    parser.add_argument("--visual", action="store_true", help="Escena visual al crear simulación nueva")
    parser.add_argument("--api", default="http://127.0.0.1:3150")
    parser.add_argument("--name", help="Nombre del administrador inicial")
    parser.add_argument("--email", help="Correo del administrador inicial")
    parser.add_argument("--role", help="Rol de PostgreSQL de la API (grant-app-role)")
    parser.add_argument(
        "--confirm-demo", action="store_true", help="Autoriza cargar datos ficticios en esta base"
    )
    args = parser.parse_args()
    if args.visual and args.command != "seed-simulation":
        parser.error("--visual solo corresponde a seed-simulation")
    try:
        settings = Settings()
    except (ValidationError, SettingsError) as error:
        parser.error(str(error))
    if args.command == "serve":
        server_options = (
            production_server_options(parser, args)
            if settings.environment == "production"
            else {"host": "127.0.0.1", "port": 3150 if args.port is None else args.port}
        )
        uvicorn.run(
            "restaurant_backend.api.main:create_app",
            factory=True,
            reload=args.reload,
            reload_dirs=[str(SERVICES_ROOT / "src")] if args.reload else None,
            ws_max_size=8192,
            access_log=False,
            log_level="info",
            **server_options,
        )
    elif args.command == "migrate":
        config = Config(str(SERVICES_ROOT / "alembic.ini"))
        command.upgrade(config, "head")
    elif args.command == "grant-app-role":
        if not args.role or not APP_ROLE_RE.fullmatch(args.role):
            parser.error("grant-app-role requiere --role con un nombre de rol simple")
        database = Database(settings.database_url)
        try:
            if database.engine.dialect.name != "postgresql":
                parser.error("grant-app-role solo aplica a PostgreSQL")
            with database.engine.begin() as connection:
                grant_app_role(connection, args.role)
        finally:
            database.engine.dispose()
        print(f"Permisos de la API concedidos a {args.role}.")
    elif args.command in {"bootstrap-admin", "seed-public-demo"}:
        if "database_url" not in settings.model_fields_set:
            parser.error("Configura explícitamente DATABASE_URL para el provisionamiento")
        if args.command == "bootstrap-admin":
            if not args.name or not args.email:
                parser.error("bootstrap-admin requiere --name y --email")
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("error", GetPassWarning)
                    password = getpass("Contraseña del administrador: ")
                    confirmation = getpass("Confirma la contraseña: ")
            except (GetPassWarning, EOFError, KeyboardInterrupt):
                parser.error("Usa una terminal interactiva con entrada de contraseña oculta")
            if password != confirmation or password != password.strip():
                parser.error("Las contraseñas deben coincidir y no tener espacios al principio o al final")
            try:
                admin = InitialAdmin(name=args.name, email=args.email, password=password)
            except ValidationError:
                parser.error("Indica nombre y correo válidos y una contraseña de 16 a 256 caracteres")
        elif not args.confirm_demo:
            parser.error("Usa --confirm-demo para autorizar la carga de datos ficticios en DATABASE_URL")

        try:
            database = Database(settings.database_url)
            try:
                with database.sessions.begin() as db:
                    if args.command == "bootstrap-admin":
                        bootstrap_admin(db, admin)
                    else:
                        created = seed_public_demo(db, settings)
            finally:
                database.engine.dispose()
        except DomainError as error:
            parser.error(str(error))
        except (SQLAlchemyError, ValueError):
            parser.error("No se completó el provisionamiento. Comprueba la conexión y el esquema de la base.")
        print(
            "Administrador de plataforma creado."
            if args.command == "bootstrap-admin"
            else f"Restaurantes ficticios nuevos: {created}."
        )
    elif args.command == "seed-demo":
        if settings.environment not in {"development", "test"}:
            raise SystemExit("La carga demo está deshabilitada fuera de desarrollo/pruebas")
        database = Database(settings.database_url)
        with database.sessions.begin() as db:
            seed_demo(db)
        database.engine.dispose()
        print("Datos demo locales disponibles.")
    elif args.command == "seed-simulation":
        from restaurant_backend.modules.simulation.seed import seed_simulation, validate_target

        validate_target(settings)
        database = Database(settings.database_url)
        try:
            with database.sessions.begin() as db:
                result = seed_simulation(db, settings, visual=args.visual)
        finally:
            database.engine.dispose()
        print(json.dumps(result))
    else:

        def post(path, body, token=None):
            request = Request(
                args.api + path,
                data=json.dumps(body).encode(),
                headers={
                    "Content-Type": "application/json",
                    **({"Authorization": "Bearer " + token} if token else {}),
                },
            )
            with urlopen(request, timeout=10) as response:
                return json.load(response)

        session = post("/api/auth/login", {"email": "admin@demo.local", "password": "demo1234"})
        count = len(list(Path(settings.frames_directory).glob("[0-9][0-9][0-9][0-9][0-9].jpg")))
        result = post(
            "/api/restaurants/demo/vision-events",
            {
                "eventType": "detection_summary",
                "source": "python/demo-adapter",
                "payload": {
                    "frameCount": count,
                    "inference": False,
                    "note": "Adaptador Python; inferencia DINO/SAM pendiente",
                },
            },
            session["accessToken"],
        )
        print(f"Evento demo enviado con {count} fotogramas: {result['id']}")


if __name__ == "__main__":
    main()
