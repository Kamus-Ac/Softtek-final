import json

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import aware, timestamp, utcnow
from restaurant_backend.database.models import TableVisit
from restaurant_backend.modules.floor.models import FloorLayout, VisitDetails
from restaurant_backend.services import catalog


def layout(db, rid):
    catalog.restaurant(db, rid)
    row = db.get(FloorLayout, rid)
    if not row:
        return {"schemaVersion": 1, "units": "m", "revision": 0, "areas": [], "updatedAt": None}
    return {
        **json.loads(row.document_json),
        "revision": row.revision,
        "updatedAt": aware(row.updated_at).isoformat(),
    }


def save_layout(db, rid, data, user):
    catalog.restaurant(db, rid, lock=True)
    row = db.get(FloorLayout, rid)
    revision = row.revision if row else 0
    require(
        revision == data.expected_revision,
        "El plano cambió en otra sesión. Recarga antes de guardar; tu borrador no se sobrescribió.",
        409,
    )
    available = {table.id for table in catalog.tables(db, rid)}
    placed = {table.table_id for area in data.areas for table in area.tables}
    require(placed <= available, "El plano contiene mesas inexistentes, inactivas o de otro restaurante", 422)
    document = json.dumps(data.model_dump(by_alias=True, exclude={"expected_revision"}))
    if not row:
        row = FloorLayout(restaurant_id=rid, revision=1, document_json=document, updated_by=user.id)
        db.add(row)
    else:
        row.revision += 1
        row.document_json = document
        row.updated_at = utcnow()
        row.updated_by = user.id
    db.flush()
    return layout(db, rid)


def state(db, rid):
    tables = catalog.tables(db, rid)
    visits = db.scalars(
        select(TableVisit)
        .where(TableVisit.restaurant_id == rid, TableVisit.closed_at.is_(None))
        .order_by(TableVisit.opened_at.desc())
    ).all()
    details = (
        {
            row.visit_id: row
            for row in db.scalars(
                select(VisitDetails).where(
                    VisitDetails.restaurant_id == rid,
                    VisitDetails.visit_id.in_([visit.id for visit in visits]),
                )
            )
        }
        if visits
        else {}
    )
    active = {}
    for visit in visits:
        active.setdefault(visit.table_id, visit)
    result = []
    for table in tables:
        visit = active.get(table.id)
        info = details.get(visit.id) if visit else None
        result.append(
            {
                "id": table.id,
                "label": table.label,
                "seats": table.seats,
                "status": table.status,
                "occupiedAt": timestamp(table.occupied_at),
                "lastServiceAt": timestamp(table.last_service_at),
                "availability": "ready",
                "reason": "",
                "assignedWaiterId": None,
                "assignedWaiterName": None,
                "controlRevision": 0,
                "activeVisit": {
                    "id": visit.id,
                    "openedAt": timestamp(visit.opened_at),
                    "firstServiceAt": timestamp(visit.first_service_at),
                    "guestCount": info.guest_count if info else None,
                    "guestSource": info.source if info else None,
                    "guestUpdatedAt": timestamp(info.updated_at) if info else None,
                }
                if visit
                else None,
            }
        )
    return {"schemaVersion": 1, "serverNow": timestamp(utcnow()), "tables": result}


def update_guests(db, rid, visit_id, data, user):
    catalog.restaurant(db, rid, lock=True)
    visit = db.scalar(select(TableVisit).where(TableVisit.id == visit_id, TableVisit.restaurant_id == rid))
    require(visit is not None, "Visita no encontrada", 404)
    require(visit.closed_at is None, "La visita ya terminó", 409)
    table = catalog.table(db, rid, visit.table_id)
    require(
        data.guest_count is None or data.guest_count <= table.seats,
        "El conteo supera la capacidad de la mesa",
        422,
    )
    row = db.get(VisitDetails, visit.id)
    if not row:
        row = VisitDetails(visit_id=visit.id, restaurant_id=rid, source="manual")
        db.add(row)
    row.guest_count, row.source, row.updated_at, row.updated_by = (
        data.guest_count,
        "manual",
        utcnow(),
        user.id,
    )
    db.flush()
    return {"ok": True}
