"""Optional fixture applied only during creation of a new simulation database."""

import json

from sqlalchemy import select

from restaurant_backend.core.config import REPOSITORY_ROOT
from restaurant_backend.database.models import TableVisit
from restaurant_backend.modules.floor import service as floor
from restaurant_backend.modules.floor.schemas import GuestInput, MealInput, PlacesInput
from restaurant_backend.schemas.inputs import OrderInput
from restaurant_backend.services import orders


def seed_visual_scene(db, rid, user):
    fixture = REPOSITORY_ROOT / "apps/gestion/simulation/visual-service.json"
    data = json.loads(fixture.read_text(encoding="utf-8"))
    if data["schemaVersion"] != 1:
        raise ValueError("Escena visual no compatible")
    for entry in data["tables"]:
        if entry.get("addServedOrder"):
            order = orders.create_order(
                db,
                rid,
                OrderInput.model_validate(
                    {
                        "tableId": entry["tableId"],
                        "items": [{"productId": "sim-p1", "quantity": 1}],
                        "notes": "DEMO VISUAL · entrega ficticia para observar lugares",
                    }
                ),
            )
            for status in ["preparing", "ready", "served"]:
                orders.transition(db, rid, order["id"], status, user)
        visit = db.scalar(
            select(TableVisit).where(
                TableVisit.restaurant_id == rid,
                TableVisit.table_id == entry["tableId"],
                TableVisit.closed_at.is_(None),
            )
        )
        if visit is None:
            raise ValueError("La escena requiere una visita activa")
        floor.update_guests(db, rid, visit.id, GuestInput(guest_count=entry["guests"]), user)
        floor.update_places(
            db,
            rid,
            visit.id,
            PlacesInput.model_validate(
                {
                    "expectedRevision": 0,
                    "places": entry["places"],
                }
            ),
            user,
        )
        if entry.get("phase"):
            floor.update_meal(db, rid, visit.id, MealInput(expected_revision=0, phase=entry["phase"]), user)
