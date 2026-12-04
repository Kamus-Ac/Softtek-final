import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen

import uvicorn
from alembic import command
from alembic.config import Config

from restaurant_backend.core.config import SERVICES_ROOT, Settings
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database


def main():
    parser = argparse.ArgumentParser(description="Backend y visión de Restaurant Platform")
    parser.add_argument(
        "command", choices=["serve", "migrate", "seed-demo", "seed-simulation", "vision-demo"]
    )
    parser.add_argument("--port", type=int, default=3150)
    parser.add_argument("--reload", action="store_true")
    parser.add_argument("--visual", action="store_true", help="Escena visual al crear simulación nueva")
    parser.add_argument("--api", default="http://127.0.0.1:3150")
    args = parser.parse_args()
    if args.visual and args.command != "seed-simulation":
        parser.error("--visual solo corresponde a seed-simulation")
    settings = Settings()
    if args.command == "serve":
        uvicorn.run(
            "restaurant_backend.api.main:create_app",
            factory=True,
            host="127.0.0.1",
            port=args.port,
            reload=args.reload,
            reload_dirs=[str(SERVICES_ROOT / "src")] if args.reload else None,
            ws_max_size=8192,
            access_log=False,
            log_level="info",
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
