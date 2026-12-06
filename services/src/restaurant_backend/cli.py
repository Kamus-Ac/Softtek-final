import argparse
import json
import os
from ipaddress import ip_network
from pathlib import Path
from urllib.request import Request, urlopen

import uvicorn
from alembic import command
from alembic.config import Config
from pydantic import ValidationError
from pydantic_settings import SettingsError

from restaurant_backend.core.config import SERVICES_ROOT, Settings
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database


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
        "command", choices=["serve", "migrate", "seed-demo", "seed-simulation", "vision-demo"]
    )
    parser.add_argument("--port", type=int, help="Puerto local (por defecto: 3150)")
    parser.add_argument("--reload", action="store_true")
    parser.add_argument("--api", default="http://127.0.0.1:3150")
    args = parser.parse_args()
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
    elif args.command == "seed-demo":
        if settings.environment not in {"development", "test"}:
            raise SystemExit("La carga demo está deshabilitada fuera de desarrollo/pruebas")
        database = Database(settings.database_url)
        with database.sessions.begin() as db:
            seed_demo(db)
        database.engine.dispose()
        print("Datos demo disponibles. Contraseña de prueba: demo1234")
    elif args.command == "seed-simulation":
        from restaurant_backend.modules.simulation.seed import seed_simulation, validate_target

        validate_target(settings)
        database = Database(settings.database_url)
        try:
            with database.sessions.begin() as db:
                result = seed_simulation(db, settings)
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
