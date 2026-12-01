import json

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.database.models import VisionEvent, VisionState
from restaurant_backend.schemas.inputs import EventInput
from restaurant_backend.services import catalog, orders
from restaurant_backend.services.serialization import serialize
from restaurant_backend.vision.rules import Observation, evaluate


def event_view(row):
    return {
        **serialize(row, exclude=("restaurant_id", "payload_json")),
        "payload": json.loads(row.payload_json),
    }


def events(db, rid):
    return [
        event_view(row)
        for row in db.scalars(
            select(VisionEvent)
            .where(VisionEvent.restaurant_id == rid)
            .order_by(VisionEvent.occurred_at.desc())
            .limit(100)
        )
    ]


def ingest(db, rid, data):
    catalog.restaurant(db, rid, lock=True)
    if data.table_id:
        catalog.table(db, rid, data.table_id)
    if data.event_type == "table_unattended":
        require(bool(data.table_id), "Falta la mesa de la alerta")
        prior = db.scalar(
            select(VisionEvent).where(
                VisionEvent.restaurant_id == rid,
                VisionEvent.table_id == data.table_id,
                VisionEvent.event_type == data.event_type,
                VisionEvent.acknowledged_at.is_(None),
            )
        )
        if prior:
            return event_view(prior)
        table = catalog.table(db, rid, data.table_id)
        require(table.status != "free", "No se puede alertar por una mesa libre")
        table.status = "waiting"
    row = VisionEvent(
        restaurant_id=rid,
        table_id=data.table_id,
        event_type=data.event_type,
        severity=data.severity,
        source=data.source,
        payload_json=json.dumps(data.payload),
    )
    db.add(row)
    db.flush()
    return event_view(row)


def observe(db, rid, data):
    config = catalog.restaurant(db, rid, lock=True)
    table = catalog.table(db, rid, data.table_id)
    require(data.action == "arrive" or table.status != "free", "Primero ocupa la mesa o simula la llegada")
    orders.ensure_visit(db, rid, table.id)
    state = db.get(VisionState, (rid, table.id))
    if not state:
        state = VisionState(
            restaurant_id=rid, table_id=table.id, elapsed_seconds=0, guests=min(table.seats, 2)
        )
        db.add(state)
    elapsed = state.elapsed_seconds + config.threshold_seconds + 1 if data.action == "wait" else 0
    observation = Observation(
        min(table.seats, 2) if data.action == "arrive" else state.guests,
        data.action == "attend",
        data.action == "dish",
        elapsed,
    )
    result = evaluate(observation, config.threshold_seconds)
    state.elapsed_seconds, state.guests = elapsed, observation.guests
    public_observation = {
        "guests": observation.guests,
        "waiterPresent": observation.waiter_present,
        "dishDelivered": observation.dish_delivered,
        "secondsSinceService": elapsed,
    }
    payload = {
        **public_observation,
        "inference": False,
        "mode": "guided-demo",
        "frameIndex": data.frame_index,
        "classes": {
            "diners": observation.guests,
            "waiters": int(observation.waiter_present),
            "tables": 1,
            "dishes": int(observation.dish_delivered),
        },
    }
    if result["attended"]:
        orders.attended(db, rid, table.id)
        if table.status == "waiting":
            table.status = "occupied"
    db.flush()
    event = ingest(
        db,
        rid,
        EventInput(
            table_id=table.id,
            event_type="table_unattended" if result["unattended"] else "detection_summary",
            severity="warning" if result["unattended"] else "info",
            source="simulacion.1/guided-demo",
            payload=payload,
        ),
    )
    return {
        "observation": public_observation,
        "result": result,
        "event": event,
        "table": serialize(table, exclude=("restaurant_id", "active")),
    }
