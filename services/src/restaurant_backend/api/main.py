import asyncio
import json
import time
from contextlib import asynccontextmanager
from threading import Lock
from uuid import uuid4

from fastapi import FastAPI, Request, WebSocket
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError

from restaurant_backend.api.realtime import Hub
from restaurant_backend.api.routes import auth, catalog, media, operations, pages, public, vision
from restaurant_backend.core.config import Settings
from restaurant_backend.core.errors import DomainError, require
from restaurant_backend.database.models import Base
from restaurant_backend.database.seed import seed_demo
from restaurant_backend.database.session import Database
from restaurant_backend.modules.floor import router as floor
from restaurant_backend.modules.inventory import router as inventory_router
from restaurant_backend.modules.kitchen import router as kitchen
from restaurant_backend.modules.ordering import accounts_router, payments_router
from restaurant_backend.modules.ordering import router as ordering
from restaurant_backend.modules.zomak_ai import router as zomak_ai
from restaurant_backend.modules.zomak_ai.service import ZomakAI
from restaurant_backend.services.auth import authenticate, authorize
from restaurant_backend.services.vision_live import LiveVision
from restaurant_backend.services.vision_tables import TableStates

READINESS_TIMEOUT_SECONDS = 4


class RateLimiter:
    limits = {"login": 20, "register": 10, "reserve": 20, "reservation_read": 60, "reservation_cancel": 20}

    def __init__(self, *, production: bool):
        self.entries = {}
        self.lock = Lock()
        self.production = production

    def check(self, request, action):
        key = (request.client.host if request.client else "local", action)
        with self.lock:
            now = time.monotonic()
            if len(self.entries) >= 5000 and key not in self.entries:
                self.entries = {entry: value for entry, value in self.entries.items() if value[1] > now}
                require(len(self.entries) < 5000, "Demasiados intentos. Intenta más tarde.", 429)
            count, until = self.entries.get(key, (0, now + 600))
            if until <= now:
                count, until = 0, now + 600
            # Fuera de producción el límite solo evita abusos: la suite E2E inicia
            # sesión más de 120 veces en 10 minutos desde la misma IP.
            limit = self.limits[action] if self.production else 1000
            require(count < limit, "Demasiados intentos. Intenta más tarde.", 429)
            self.entries[key] = (count + 1, until)


def create_app(settings: Settings | None = None):
    settings = settings or Settings()
    if settings.initialize_test_database:
        require(settings.environment == "test", "La inicialización automática solo está permitida en pruebas")
    database = Database(settings.database_url, production=settings.environment == "production")
    if settings.initialize_test_database:
        Base.metadata.create_all(database.engine)
        with database.sessions.begin() as db:
            seed_demo(db)
    hub = Hub(database)
    readiness_task: asyncio.Task[bool] | None = None

    @asynccontextmanager
    async def lifespan(app):
        yield
        await hub.close()
        database.engine.dispose()

    app = FastAPI(
        title="Restaurant Platform API", version="0.3.0", lifespan=lifespan, max_body_size=2_000_000
    )
    app.state.live_vision = LiveVision()
    app.state.table_states = TableStates()
    app.state.zomak_ai = ZomakAI(settings)
    app.state.database, app.state.settings, app.state.hub, app.state.rate = (
        database,
        settings,
        hub,
        RateLimiter(production=settings.environment == "production"),
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Reservation-Token"],
        expose_headers=["Retry-After"],
        allow_credentials=False,
    )

    @app.middleware("http")
    async def metadata(request: Request, call_next):
        request.state.request_id = str(uuid4())
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        if (
            request.headers.get("authorization")
            or request.url.path.startswith("/api/")
            or "/reservations" in request.url.path
        ):
            response.headers["Cache-Control"] = "no-store"
        if "/reservations" in request.url.path:
            response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.exception_handler(DomainError)
    async def domain_error(request, error):
        retry = (
            error.retry_after
            if error.retry_after is not None
            else (1 if request.url.path.endswith("/vision/live") else 600)
        )
        return JSONResponse(
            {"error": str(error), "code": error.code, "requestId": request.state.request_id},
            status_code=error.status,
            headers={"Retry-After": str(retry)}
            if error.status == 429 or error.retry_after is not None
            else {},
        )

    @app.exception_handler(IntegrityError)
    async def conflict(request, error):
        return JSONResponse(
            {
                "error": "Los datos entran en conflicto con un registro existente",
                "code": "conflict",
                "requestId": request.state.request_id,
            },
            status_code=409,
        )

    @app.exception_handler(RequestValidationError)
    @app.exception_handler(ValidationError)
    async def invalid(request, error):
        return JSONResponse(
            {
                "error": "Datos inválidos",
                "code": "validation_error",
                "details": [{"field": list(item["loc"]), "message": item["msg"]} for item in error.errors()],
            },
            status_code=422,
        )

    @app.get("/health", tags=["system"])
    def health():
        return {
            "status": "ok",
            "version": "0.3.0",
            "database": database.engine.dialect.name,
            "backend": "python-fastapi",
            "vision": "guided-demo",
            "email": "demo-outbox",
        }

    @app.get("/ready", tags=["system"], responses={503: {"description": "Servicio sin disponibilidad"}})
    async def ready():
        nonlocal readiness_task
        # Concurrent probes share a single connection attempt even if a caller times out.
        if readiness_task is None or readiness_task.done():
            readiness_task = asyncio.create_task(
                asyncio.to_thread(database.has_schema, Base.metadata.tables.values())
            )
        try:
            available = await asyncio.wait_for(
                asyncio.shield(readiness_task), timeout=READINESS_TIMEOUT_SECONDS
            )
        except TimeoutError:
            available = False
        return JSONResponse(
            {"status": "ready" if available else "not_ready"},
            status_code=200 if available else 503,
            headers={"Cache-Control": "no-store"},
        )

    for router in [
        auth.router,
        public.router,
        catalog.router,
        media.router,
        operations.router,
        pages.router,
        zomak_ai.router,
        vision.router,
        floor.router,
        ordering.router,
        accounts_router.router,
        payments_router.router,
        kitchen.router,
        inventory_router.router,
    ]:
        app.include_router(router)

    @app.websocket("/ws")
    async def websocket(socket: WebSocket):
        await socket.accept()
        try:
            origin = socket.headers.get("origin")
            require(
                origin in settings.cors_origins or (origin is None and settings.environment != "production"),
                "Origen no permitido",
                403,
            )
            raw = await asyncio.wait_for(socket.receive_text(), timeout=5)
            require(len(raw) <= 8192, "Mensaje demasiado grande")
            data = json.loads(raw)
            require(isinstance(data, dict), "Inicio de sesión WebSocket inválido")
            token, rid = data.get("token"), data.get("restaurantId")
            require(isinstance(token, str) and isinstance(rid, str), "Inicio de sesión WebSocket inválido")
            with database.sessions() as db:
                user = authenticate(db, "Bearer " + token)
                require(user is not None, "Sesión inválida", 401)
                authorize(user, rid)
            hub.connections[socket] = (token, rid)
            await socket.send_json({"type": "connected"})
            while True:
                # Only the initial authentication frame is accepted; no client-side business commands.
                message = await socket.receive_text()
                require(len(message) <= 8192, "Mensaje demasiado grande")
        except Exception:
            try:
                await socket.close(1008)
            except Exception:
                pass
        finally:
            hub.connections.pop(socket, None)

    return app
