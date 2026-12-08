import hashlib
import json
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import aware, timestamp, token, utcnow
from restaurant_backend.database.models import MailOutbox, Reservation, Table, TableVisit
from restaurant_backend.modules.floor.availability import unavailable_ids
from restaurant_backend.modules.floor.models import VisitDetails
from restaurant_backend.services import catalog
from restaurant_backend.services.orders import ensure_visit
from restaurant_backend.services.serialization import serialize

BUSINESS_ZONE = ZoneInfo("America/Mexico_City")


def booking_instant(value):
    # Slot writes use CDMX wall time. SQLite discards its offset; PostgreSQL
    # preserves an aware instant. Reattach only the known reservation zone.
    return aware(value.replace(tzinfo=BUSINESS_ZONE) if value.tzinfo is None else value)


def booking_now():
    # Bind in the same zone used by slot() so SQLite compares wall times.
    return utcnow().astimezone(BUSINESS_ZONE)


def slot(db, rid, data):
    profile = catalog.restaurant(db, rid)
    start = datetime.combine(data.date, data.time, tzinfo=BUSINESS_ZONE)
    end = start + timedelta(minutes=90)
    require(start >= utcnow() - timedelta(minutes=5), "Elige una fecha y hora futuras")
    require(start <= utcnow() + timedelta(days=90), "La reserva debe estar dentro de los próximos 90 días")
    require(
        profile.opening_time <= start.strftime("%H:%M")
        and end.date() == start.date()
        and end.strftime("%H:%M") <= profile.closing_time,
        "La reserva de 90 minutos debe quedar dentro del horario",
    )
    return start, end


def available(db, rid, data, exclude_id=None):
    start, end = slot(db, rid, data)
    result = []
    unavailable = unavailable_ids(db, rid)
    for table in catalog.tables(db, rid):
        if table.seats < data.guests or table.id in unavailable:
            continue
        conflict = db.scalar(
            select(Reservation.id).where(
                Reservation.restaurant_id == rid,
                Reservation.table_id == table.id,
                Reservation.status.in_(["confirmed", "arrived"]),
                Reservation.starts_at < end,
                Reservation.ends_at > start,
                Reservation.id != exclude_id if exclude_id else True,
            )
        )
        immediate = start < utcnow() + timedelta(minutes=90)
        if not conflict and not (immediate and table.status != "free"):
            result.append(table)
    return result


def version(row):
    """Precondition for the consulted state, not a monotonically increasing revision."""
    document = [
        row.id,
        row.table_id,
        row.status,
        row.guests,
        row.customer_name,
        row.email,
        timestamp(booking_instant(row.starts_at)),
        timestamp(booking_instant(row.ends_at)),
    ]
    return hashlib.sha256(json.dumps(document, ensure_ascii=False).encode()).hexdigest()


def confirmed(db, rid, reservation_id, expected_version=None):
    row = db.scalar(
        select(Reservation)
        .where(Reservation.id == reservation_id, Reservation.restaurant_id == rid)
        .execution_options(populate_existing=True)
    )
    require(row is not None, "Reserva no encontrada", 404)
    require(
        expected_version is None or version(row) == expected_version,
        "La reserva cambió en otra sesión. Actualiza la agenda y revisa su horario, mesa y estado.",
        409,
    )
    require(
        row.status == "confirmed",
        "La reserva ya no está confirmada. No se puede modificar ni registrar otra llegada.",
        409,
    )
    return row


def reservation_view(db, row):
    table = db.get(Table, row.table_id)
    require(table is not None and table.restaurant_id == row.restaurant_id, "Mesa no encontrada", 404)
    result = serialize(row, exclude=("restaurant_id", "customer_id", "customer_name", "secret", "consent_at"))
    return {
        **result,
        "name": row.customer_name,
        "tableLabel": table.label,
        "startsAt": timestamp(booking_instant(row.starts_at)),
        "endsAt": timestamp(booking_instant(row.ends_at)),
        "version": version(row),
    }


def list_reservations(db, rid):
    return [
        reservation_view(db, row)
        for row in db.scalars(
            select(Reservation).where(Reservation.restaurant_id == rid).order_by(Reservation.starts_at.desc())
        )
    ]


def confirmation_link(public_origin, row):
    return f"{public_origin}/reserva/{row.id}#token={row.secret}"


def reserve(db, rid, data, settings, customer_id=None):
    # Serializes allocation per restaurant in PostgreSQL; SQLite writes use BEGIN IMMEDIATE.
    catalog.restaurant(db, rid, lock=True)
    require(data.consent is True, "Se requiere consentimiento de privacidad")
    start, end = slot(db, rid, data)
    candidates = available(db, rid, data)
    chosen = (
        next((t for t in candidates if t.id == data.table_id), None)
        if data.table_id
        else next(iter(sorted(candidates, key=lambda t: (t.seats, t.id))), None)
    )
    require(chosen is not None, "Esa mesa u horario ya no está disponible", 409)
    row = Reservation(
        restaurant_id=rid,
        table_id=chosen.id,
        customer_id=customer_id,
        customer_name=data.name,
        email=data.email.lower(),
        guests=data.guests,
        starts_at=start,
        ends_at=end,
        secret=token(),
    )
    db.add(row)
    db.flush()
    link = confirmation_link(settings.public_origin, row)
    db.add(
        MailOutbox(
            restaurant_id=rid,
            recipient=row.email,
            subject="Reserva confirmada — " + catalog.restaurant(db, rid).name,
            body=f"Confirmación simulada de reserva para {row.guests} personas.",
        )
    )
    db.flush()
    return {
        **reservation_view(db, row),
        "token": row.secret,
        "confirmationUrl": link,
        "emailMode": "demo-outbox",
    }


def reschedule(db, rid, reservation_id, data, settings):
    catalog.restaurant(db, rid, lock=True)
    row = confirmed(db, rid, reservation_id, data.expected_version)
    start, end = slot(db, rid, data)
    chosen = next((table for table in available(db, rid, data, row.id) if table.id == data.table_id), None)
    require(chosen is not None, "Esa mesa u horario ya no está disponible. Consulta otra opción.", 409)
    require(
        row.table_id != chosen.id
        or row.guests != data.guests
        or booking_instant(row.starts_at) != booking_instant(start),
        "Cambia el horario, las personas o la mesa antes de guardar.",
    )
    row.table_id, row.guests, row.starts_at, row.ends_at = chosen.id, data.guests, start, end
    link = settings.public_origin + "/reserva/" + row.id + "?token=" + row.secret
    db.add(
        MailOutbox(
            restaurant_id=rid,
            recipient=row.email,
            subject="Reserva actualizada",
            body=f"Hola {row.customer_name}. Nuevo horario: {data.date} {data.time} CDMX, {row.guests} personas, {chosen.label}. Consulta: {link}",
        )
    )
    db.flush()
    return reservation_view(db, row)


def transition(db, rid, reservation_id, status, expected_version=None, actor_id=None):
    catalog.restaurant(db, rid, lock=True)
    row = confirmed(db, rid, reservation_id, expected_version)
    require(status in {"cancelled", "arrived"}, "Cambio de estado de reserva no permitido", 409)
    if status == "arrived":
        table = catalog.table(db, rid, row.table_id)
        require(
            table.status == "free",
            "La mesa sigue ocupada. Libera o reasigna antes de registrar la llegada.",
            409,
        )
        require(table.seats >= row.guests, "La capacidad actual no cubre la reserva. Reasigna la mesa.", 409)
        require(
            booking_instant(row.ends_at) >= utcnow()
            and booking_instant(row.starts_at) <= utcnow() + timedelta(minutes=90),
            "La llegada se registra cerca del horario reservado",
            409,
        )
        ensure_visit(db, rid, row.table_id)
        visit = db.scalar(
            select(TableVisit).where(
                TableVisit.restaurant_id == rid,
                TableVisit.table_id == row.table_id,
                TableVisit.closed_at.is_(None),
            )
        )
        if db.get(VisitDetails, visit.id) is None:
            db.add(
                VisitDetails(
                    visit_id=visit.id,
                    restaurant_id=rid,
                    guest_count=row.guests,
                    source="reservation",
                    updated_by=actor_id,
                )
            )
    row.status = status
    db.flush()
    return reservation_view(db, row)
