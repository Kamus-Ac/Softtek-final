import json
from datetime import timedelta

from sqlalchemy import func, select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import aware, timestamp, utcnow
from restaurant_backend.database.models import Order, Reservation, TableVisit, User
from restaurant_backend.modules.floor.models import (
    FloorLayout,
    MealProgress,
    PlaceObservation,
    TableControl,
    VisitDetails,
)
from restaurant_backend.modules.kitchen.production_models import KitchenLineState
from restaurant_backend.modules.ordering.models import OrderState
from restaurant_backend.services import auth, catalog
from restaurant_backend.services.reservations import booking_instant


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


# Ventana en la que una reserva confirmada se anuncia en el plano como próxima.
UPCOMING_RESERVATION_WINDOW = timedelta(hours=3)


def upcoming_reservations(db, rid, now):
    """Siguiente reserva confirmada por mesa: en curso o que empieza dentro de la ventana."""
    upcoming = {}
    # SQLite guarda la hora de pared de CDMX sin zona: el filtro SQL solo acota
    # con margen y la comparación exacta usa el instante real de la reserva.
    margin = timedelta(days=1)
    for row in db.scalars(
        select(Reservation)
        .where(
            Reservation.restaurant_id == rid,
            Reservation.status == "confirmed",
            Reservation.ends_at > now - margin,
            Reservation.starts_at <= now + UPCOMING_RESERVATION_WINDOW + margin,
        )
        .order_by(Reservation.starts_at)
    ):
        if (
            booking_instant(row.ends_at) > now
            and booking_instant(row.starts_at) <= now + UPCOMING_RESERVATION_WINDOW
        ):
            upcoming.setdefault(row.table_id, row)
    return upcoming


def state(db, rid):
    now = utcnow()
    tables = catalog.tables(db, rid)
    reservations = upcoming_reservations(db, rid, now)
    service_orders = {}
    quantities = {
        oid: (ready, served)
        for oid, ready, served in db.execute(
            select(
                KitchenLineState.order_id, func.sum(KitchenLineState.ready), func.sum(KitchenLineState.served)
            )
            .join(Order, Order.id == KitchenLineState.order_id)
            .where(
                KitchenLineState.restaurant_id == rid,
                Order.restaurant_id == rid,
                Order.status.not_in(["paid", "cancelled"]),
            )
            .group_by(KitchenLineState.order_id)
        )
    }
    revisions = {
        row.order_id: row.revision
        for row in db.scalars(
            select(OrderState)
            .join(Order, Order.id == OrderState.order_id)
            .where(OrderState.restaurant_id == rid, Order.status.not_in(["paid", "cancelled"]))
        )
    }
    for order in db.scalars(
        select(Order)
        .where(Order.restaurant_id == rid, Order.status.not_in(["paid", "cancelled"]))
        .order_by(Order.created_at)
    ):
        service_orders.setdefault(order.table_id, []).append(
            {
                "id": order.id,
                "revision": revisions.get(order.id, 0),
                "item": order.item,
                "status": order.status,
                "createdAt": timestamp(order.created_at),
                "updatedAt": timestamp(order.updated_at),
                "readyPreparations": quantities.get(order.id, (None, None))[0],
                "servedPreparations": quantities.get(order.id, (None, None))[1],
            }
        )
    meals = {
        row.visit_id: row
        for row in db.scalars(
            select(MealProgress)
            .join(TableVisit, TableVisit.id == MealProgress.visit_id)
            .where(MealProgress.restaurant_id == rid, TableVisit.closed_at.is_(None))
        )
    }
    visuals = {
        row.visit_id: row
        for row in db.scalars(
            select(PlaceObservation)
            .join(TableVisit, TableVisit.id == PlaceObservation.visit_id)
            .where(PlaceObservation.restaurant_id == rid, TableVisit.closed_at.is_(None))
        )
    }
    controls = {
        row.table_id: (row, name)
        for row, name in db.execute(
            select(TableControl, User.name)
            .outerjoin(User, User.id == TableControl.assigned_waiter_id)
            .where(TableControl.restaurant_id == rid)
        )
    }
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
        control, waiter_name = controls.get(table.id, (None, None))
        visit = active.get(table.id)
        info = details.get(visit.id) if visit else None
        booking = reservations.get(table.id)
        result.append(
            {
                "id": table.id,
                "label": table.label,
                "seats": table.seats,
                "status": table.status,
                "occupiedAt": timestamp(table.occupied_at),
                "lastServiceAt": timestamp(table.last_service_at),
                "availability": control.availability if control else "ready",
                "reason": control.reason if control else "",
                "assignedWaiterId": control.assigned_waiter_id if control else None,
                "assignedWaiterName": waiter_name,
                "controlRevision": control.revision if control else 0,
                "activeOrders": len(service_orders.get(table.id, [])),
                "serviceOrders": service_orders.get(table.id, []),
                "upcomingReservation": {
                    "id": booking.id,
                    "name": booking.customer_name,
                    "guests": booking.guests,
                    "startsAt": timestamp(booking_instant(booking.starts_at)),
                    "endsAt": timestamp(booking_instant(booking.ends_at)),
                }
                if booking
                else None,
                "activeVisit": {
                    "id": visit.id,
                    "openedAt": timestamp(visit.opened_at),
                    "firstServiceAt": timestamp(visit.first_service_at),
                    "guestCount": info.guest_count if info else None,
                    "guestSource": info.source if info else None,
                    "guestUpdatedAt": timestamp(info.updated_at) if info else None,
                    "visual": {
                        "revision": visuals[visit.id].revision,
                        "updatedAt": timestamp(visuals[visit.id].updated_at),
                        "source": "manual",
                        "places": json.loads(visuals[visit.id].document_json),
                    }
                    if visit.id in visuals
                    else None,
                    "meal": {
                        "phase": meals[visit.id].phase,
                        "revision": meals[visit.id].revision,
                        "updatedAt": timestamp(meals[visit.id].updated_at),
                    }
                    if visit.id in meals
                    else None,
                }
                if visit
                else None,
            }
        )
    return {"schemaVersion": 1, "serverNow": timestamp(now), "tables": result}


def update_guests(db, rid, visit_id, data, user):
    catalog.restaurant(db, rid, lock=True)
    visit = db.scalar(select(TableVisit).where(TableVisit.id == visit_id, TableVisit.restaurant_id == rid))
    require(visit is not None, "Visita no encontrada", 404)
    require(visit.closed_at is None, "La visita ya terminó", 409)
    table = catalog.table(db, rid, visit.table_id)
    visual = db.get(PlaceObservation, visit.id)
    highest = max((place["place"] for place in json.loads(visual.document_json)), default=0) if visual else 0
    require(
        not highest or (data.guest_count is not None and data.guest_count >= highest),
        "Retira o actualiza las observaciones de lugares antes de reducir el conteo",
        409,
    )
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


def update_meal(db, rid, visit_id, data, user):
    catalog.restaurant(db, rid, lock=True)
    visit = db.scalar(select(TableVisit).where(TableVisit.id == visit_id, TableVisit.restaurant_id == rid))
    require(visit is not None, "Visita no encontrada", 404)
    require(visit.closed_at is None, "La visita ya terminó", 409)
    row = db.get(MealProgress, visit_id)
    require(
        (row.revision if row else 0) == data.expected_revision,
        "La observación cambió en otra sesión. Actualiza antes de confirmar.",
        409,
    )
    if data.phase != "unknown":
        delivered = db.scalar(
            select(Order.id).where(
                Order.restaurant_id == rid,
                Order.table_id == visit.table_id,
                Order.status == "served",
                Order.created_at >= visit.opened_at,
            )
        )
        require(delivered is not None, "Registra una entrega antes de confirmar el avance de comida", 409)
    if not row:
        row = MealProgress(visit_id=visit_id, restaurant_id=rid, updated_by=user.id, phase=data.phase)
        db.add(row)
    else:
        row.revision += 1
        row.phase = data.phase
    row.updated_at, row.updated_by = utcnow(), user.id
    db.flush()
    return {"ok": True, "revision": row.revision}


def update_places(db, rid, visit_id, data, user):
    catalog.restaurant(db, rid, lock=True)
    visit = db.scalar(select(TableVisit).where(TableVisit.id == visit_id, TableVisit.restaurant_id == rid))
    require(visit is not None, "Visita no encontrada", 404)
    require(visit.closed_at is None, "La visita ya terminó", 409)
    row = db.get(PlaceObservation, visit_id)
    require(
        (row.revision if row else 0) == data.expected_revision,
        "Los lugares cambiaron en otra sesión. Actualiza antes de confirmar.",
        409,
    )
    guests = db.get(VisitDetails, visit_id)
    count = guests.guest_count if guests else None
    require(
        not data.places or (count is not None and all(place.place <= count for place in data.places)),
        "Declara primero los comensales y usa lugares dentro de ese conteo",
        422,
    )
    if any(place.state in {"eating", "finished", "dirty"} for place in data.places):
        delivered = db.scalar(
            select(Order.id).where(
                Order.restaurant_id == rid,
                Order.table_id == visit.table_id,
                Order.status == "served",
                Order.created_at >= visit.opened_at,
            )
        )
        require(delivered is not None, "Registra una entrega antes de observar comida o vajilla usada", 409)
    document = json.dumps(
        [place.model_dump() for place in sorted(data.places, key=lambda place: place.place)]
    )
    if row:
        row.revision += 1
        row.document_json = document
    else:
        row = PlaceObservation(
            visit_id=visit_id, restaurant_id=rid, document_json=document, updated_by=user.id
        )
        db.add(row)
    row.updated_at, row.updated_by = utcnow(), user.id
    db.flush()
    return {"ok": True, "revision": row.revision}


def update_control(db, rid, tid, data, user):
    catalog.restaurant(db, rid, lock=True)
    table = catalog.table(db, rid, tid)
    row = db.get(TableControl, tid)
    revision = row.revision if row else 0
    require(
        data.expected_revision == revision,
        "La mesa cambió en otra sesión. Recarga su ficha antes de guardar.",
        409,
    )
    changes = data.model_dump(exclude_unset=True, exclude={"expected_revision"})
    require(bool(changes), "Faltan cambios del control", 422)
    availability = changes.get("availability", row.availability if row else "ready")
    require(availability in {"ready", "cleaning", "blocked"}, "Disponibilidad inválida", 422)
    reason = changes.get("reason", row.reason if row else "") or ""
    if "availability" in changes and availability != "ready":
        visit = db.scalar(
            select(TableVisit.id).where(
                TableVisit.restaurant_id == rid, TableVisit.table_id == tid, TableVisit.closed_at.is_(None)
            )
        )
        pending = db.scalar(
            select(Order.id).where(
                Order.restaurant_id == rid, Order.table_id == tid, Order.status.not_in(["paid", "cancelled"])
            )
        )
        require(
            table.status == "free" and visit is None and pending is None,
            "Solo se puede bloquear o limpiar una mesa libre, sin visita ni pedidos activos",
            409,
        )
    require(availability == "ready" or bool(reason.strip()), "Escribe el motivo de limpieza o bloqueo", 422)
    if "assigned_waiter_id" in changes:
        auth.require_role(user, auth.MANAGE)
        waiter_id = changes["assigned_waiter_id"]
        if waiter_id:
            waiter = db.scalar(
                select(User).where(
                    User.id == waiter_id,
                    User.restaurant_id == rid,
                    User.active.is_(True),
                    User.role == "mesero",
                )
            )
            require(waiter is not None, "Selecciona un mesero activo de este restaurante", 422)
    if not row:
        row = TableControl(
            table_id=tid,
            restaurant_id=rid,
            revision=1,
            availability=availability,
            reason="",
            updated_by=user.id,
        )
        db.add(row)
    else:
        row.revision += 1
    row.availability, row.reason = availability, reason if availability != "ready" else ""
    if "assigned_waiter_id" in changes:
        row.assigned_waiter_id = changes["assigned_waiter_id"]
    row.updated_at, row.updated_by = utcnow(), user.id
    db.flush()
    return {"ok": True, "revision": row.revision}
