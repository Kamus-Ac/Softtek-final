from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import aware, timestamp, token, utcnow
from restaurant_backend.database.models import MailOutbox, Reservation, Table
from restaurant_backend.modules.floor.availability import unavailable_ids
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


def available(db, rid, data):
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
            )
        )
        immediate = start < utcnow() + timedelta(minutes=90)
        if not conflict and not (immediate and table.status != "free"):
            result.append(table)
    return result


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
    }


def list_reservations(db, rid):
    return [
        reservation_view(db, row)
        for row in db.scalars(
            select(Reservation).where(Reservation.restaurant_id == rid).order_by(Reservation.starts_at.desc())
        )
    ]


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
    link = settings.public_origin + "/reserva/" + row.id + "?token=" + row.secret
    db.add(
        MailOutbox(
            restaurant_id=rid,
            recipient=row.email,
            subject="Reserva confirmada — " + catalog.restaurant(db, rid).name,
            body=f"Hola {row.customer_name}. Reserva para {row.guests} personas. Consulta o cancela: {link}",
        )
    )
    db.flush()
    return {
        **reservation_view(db, row),
        "token": row.secret,
        "confirmationUrl": link,
        "emailMode": "demo-outbox",
    }


def transition(db, rid, reservation_id, status):
    catalog.restaurant(db, rid, lock=True)
    row = db.scalar(
        select(Reservation).where(Reservation.id == reservation_id, Reservation.restaurant_id == rid)
    )
    require(row is not None, "Reserva no encontrada", 404)
    require(
        row.status == "confirmed" and status in {"cancelled", "arrived"},
        "Cambio de estado de reserva no permitido",
        409,
    )
    if status == "arrived":
        require(catalog.table(db, rid, row.table_id).status == "free", "La mesa sigue ocupada", 409)
        require(
            booking_instant(row.ends_at) >= utcnow()
            and booking_instant(row.starts_at) <= utcnow() + timedelta(minutes=90),
            "La llegada se registra cerca del horario reservado",
            409,
        )
        ensure_visit(db, rid, row.table_id)
    row.status = status
    db.flush()
    return reservation_view(db, row)
