"""Carga idempotente en una base aislada, reutilizando reglas de la aplicación."""

import json
import re
from datetime import time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.engine import make_url

from restaurant_backend.core.config import REPOSITORY_ROOT, SERVICES_ROOT
from restaurant_backend.core.security import password_hash, utcnow
from restaurant_backend.database.models import (
    MailOutbox,
    Order,
    Product,
    Restaurant,
    RestaurantPage,
    TableVisit,
    User,
    VisionEvent,
    VisionSource,
    Zone,
)
from restaurant_backend.database.models import Table as RestaurantTable
from restaurant_backend.modules.floor import service as floor
from restaurant_backend.modules.floor.schemas import ControlInput, GuestInput, LayoutInput
from restaurant_backend.modules.ordering import service as ordering
from restaurant_backend.modules.ordering.models import OrderEvent
from restaurant_backend.modules.ordering.schemas import OptionsInput
from restaurant_backend.schemas.inputs import Booking, EventInput, OrderInput, PageInput, ZoneInput
from restaurant_backend.services import orders, pages, reservations, vision

FIXTURE = REPOSITORY_ROOT / "apps/gestion/simulation/fixtures.json"


def validate_target(settings):
    """El CLI nunca permite usar Neon, beta.sqlite ni una ruta arbitraria."""
    if settings.environment not in {"development", "test"}:
        raise ValueError("La simulación está deshabilitada fuera de desarrollo/pruebas")
    url = make_url(settings.database_url)
    if url.get_backend_name() != "sqlite" or not url.database:
        raise ValueError("La simulación solo admite su base SQLite local")
    path = Path(url.database).resolve()
    if path.parent != (SERVICES_ROOT / "data").resolve() or not re.fullmatch(
        r"gestion-simulation(?:-[a-f0-9-]+)?\.sqlite", path.name
    ):
        raise ValueError("Usa el lanzador npm run simulation; no se modificará otra base")
    return path


def seed_simulation(db, settings, *, now=None, visual=False):
    if settings.environment not in {"development", "test"}:
        raise ValueError("La simulación está deshabilitada fuera de desarrollo/pruebas")
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    if data["schemaVersion"] != 1:
        raise ValueError("Versión de datos de simulación no soportada")
    rid = data["restaurant"]["id"]
    existing = db.get(Restaurant, rid)
    if existing:
        # No reescribe precios, visitas, contadores o pedidos modificados al practicar.
        return {"created": False, "restaurantId": rid}
    if db.scalar(select(Restaurant.id).limit(1)):
        raise ValueError("La carga requiere una base vacía; no se mezclará con datos existentes")
    now = now or utcnow()
    db.add(Restaurant(**data["restaurant"]))
    db.flush()
    encoded = password_hash(data["password"])
    for entry in data["users"]:
        db.add(
            User(
                **entry,
                restaurant_id=None if entry["role"] in {"platform_admin", "customer"} else rid,
                password_hash=encoded,
            )
        )
    for entry in data["tables"]:
        db.add(RestaurantTable(**entry, restaurant_id=rid))
    for entry in data["products"]:
        db.add(Product(**entry, restaurant_id=rid))
    db.flush()
    manager = db.get(User, "sim-admin")
    options = json.loads((FIXTURE.parent / "ordering-options.json").read_text(encoding="utf-8"))
    if options["schemaVersion"] != 1:
        raise ValueError("Versión de opciones de simulación no soportada")
    for entry in options["products"]:
        ordering.save_options(
            db,
            rid,
            entry["productId"],
            OptionsInput.model_validate({"expectedRevision": 0, "groups": entry["groups"]}),
            manager,
        )
    floor.save_layout(db, rid, LayoutInput.model_validate(data["layout"]), manager)
    for entry in data["orders"]:
        result = orders.create_order(db, rid, OrderInput.model_validate(entry))
        row = db.get(Order, result["id"])
        visit = db.scalar(
            select(TableVisit).where(TableVisit.table_id == entry["tableId"], TableVisit.closed_at.is_(None))
        )
        floor.update_guests(db, rid, visit.id, GuestInput(guest_count=entry["guestCount"]), manager)
        stages = {
            "new": [],
            "preparing": ["preparing"],
            "ready": ["preparing", "ready"],
            "served": ["preparing", "ready", "served"],
            "paid": ["preparing", "ready", "served"],
            "cancelled": ["cancelled"],
        }
        for status in stages[entry["status"]]:
            orders.transition(
                db,
                rid,
                row.id,
                status,
                manager,
                reason="Cancelación ficticia del escenario" if status == "cancelled" else "",
            )
        if entry["status"] in {"paid", "cancelled"}:
            orders.table_action(db, rid, entry["tableId"], "checkout")
        created = now - timedelta(minutes=entry["minutesAgo"])
        row.created_at = created
        row.updated_at = created + timedelta(minutes=4) if row.status != "new" else created
        events = list(
            db.scalars(select(OrderEvent).where(OrderEvent.order_id == row.id).order_by(OrderEvent.revision))
        )
        for index, event in enumerate(events):
            event.source, event.actor_id = "simulation", None
            event.actor_name = "Datos iniciales ficticios"
            event.occurred_at = created + (row.updated_at - created) * index / max(1, len(events) - 1)
        visit.opened_at = created - timedelta(minutes=2)
        visit.first_service_at = created
        if visit.closed_at:
            visit.closed_at = created + timedelta(minutes=10)
        else:
            table = db.get(RestaurantTable, entry["tableId"])
            table.occupied_at, table.last_service_at = visit.opened_at, created
    orders.table_action(db, rid, "sim-t6", "request-bill")
    waiting = data["waiting"]
    orders.table_action(db, rid, waiting["tableId"], "occupy")
    visit = db.scalar(
        select(TableVisit).where(TableVisit.table_id == waiting["tableId"], TableVisit.closed_at.is_(None))
    )
    visit.opened_at, visit.first_service_at = now - timedelta(minutes=waiting["minutesAgo"]), None
    table = db.get(RestaurantTable, waiting["tableId"])
    table.occupied_at, table.last_service_at = visit.opened_at, None
    alert = vision.ingest(
        db,
        rid,
        EventInput(
            table_id=table.id,
            event_type="table_unattended",
            severity="warning",
            source="gestion/simulation",
            payload={"inference": False, "secondsSinceService": waiting["minutesAgo"] * 60},
        ),
    )
    # Fecha de la alerta independiente del reloj del navegador.
    db.get(VisionEvent, alert["id"]).occurred_at = now - timedelta(minutes=2)
    for entry in data["controls"]:
        floor.update_control(
            db, rid, entry["tableId"], ControlInput.model_validate({"expectedRevision": 0, **entry}), manager
        )
    local_today = now.astimezone(ZoneInfo("America/Mexico_City")).date()
    for entry in data["reservations"]:
        booking = Booking(
            date=local_today + timedelta(days=entry["daysAhead"]),
            time=time.fromisoformat(entry["time"]),
            guests=entry["guests"],
            table_id=entry["tableId"],
            name=entry["name"],
            email=entry["email"],
            consent=True,
        )
        created = reservations.reserve(
            db,
            rid,
            booking,
            settings,
            "sim-customer" if entry["email"] == "cliente@simulation.test" else None,
        )
        if entry["status"] == "cancelled":
            reservations.transition(db, rid, created["id"], "cancelled")
            db.add(
                MailOutbox(
                    restaurant_id=rid,
                    recipient=entry["email"],
                    subject="Reserva cancelada · simulación",
                    body="Cancelación ficticia registrada en la plataforma. No se envió correo externo.",
                )
            )
    for entry in data["zones"]:
        zone = ZoneInput.model_validate(entry)
        db.add(Zone(restaurant_id=rid, table_id=zone.table_id, points_json=json.dumps(zone.points)))
    db.add(VisionSource(restaurant_id=rid, kind="frames", label="Ejemplo guiado · no calibrado", url=""))
    html, css = data["page"]["html"], data["page"]["css"]
    db.add(RestaurantPage(restaurant_id=rid, draft_json="{}", draft_html="", draft_css=""))
    db.flush()
    pages.save_page(db, rid, PageInput(project_data={"pages": [{"component": html}]}, html=html, css=css))
    pages.publish(db, rid, settings)
    db.flush()
    if visual:
        from restaurant_backend.modules.simulation.visual_demo import seed_visual_scene

        seed_visual_scene(db, rid, manager)
    return {"created": True, "restaurantId": rid, "visualScene": visual}
