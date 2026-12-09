from fastapi import APIRouter, Header, Request
from sqlalchemy import select

from restaurant_backend.api.dependencies import DB, commit
from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.database.models import Reservation, Restaurant, RestaurantPage
from restaurant_backend.modules.floor import service as floor
from restaurant_backend.modules.floor.availability import unavailable_ids
from restaurant_backend.schemas.inputs import Booking, Cancel, Slot
from restaurant_backend.services import auth, catalog, reservations

router = APIRouter(tags=["public"])


def occupancy_percent(tables):
    """% de mesas activas que no están libres ahora (sensor/visión o personal)."""
    occupied = sum(t.status != "free" for t in tables)
    return round(100 * occupied / len(tables)) if tables else None


def public_restaurant(db, slug):
    row = db.scalar(select(Restaurant).where(Restaurant.slug == slug, Restaurant.active.is_(True)))
    require(row is not None, "Restaurante no encontrado", 404)
    return row


@router.get("/public/restaurants")
def directory(
    db: DB,
    q: str = "",
    city: str = "",
    cuisine: str = "",
    guests: int | None = None,
    include_unpublished: bool = False,
):
    """Directorio público. Por defecto solo restaurantes con página publicada;
    con ``include_unpublished`` también los activos aún sin página (no navegables)."""
    published = RestaurantPage.published_at.is_not(None)
    query = select(Restaurant, published.label("published")).outerjoin(RestaurantPage)
    query = query.where(Restaurant.active.is_(True))
    if not include_unpublished:
        query = query.where(published)
    for value, column in [(q, Restaurant.name), (city, Restaurant.city), (cuisine, Restaurant.cuisine)]:
        if value:
            query = query.where(column.ilike("%" + value[:100] + "%"))
    if guests is not None:
        require(1 <= guests <= 30, "Personas inválidas")
    rows = []
    for r, is_published in db.execute(query.order_by(Restaurant.name)):
        tables = catalog.tables(db, r.id)
        if guests is not None and not any(t.seats >= guests for t in tables):
            continue
        rows.append(
            {
                **catalog.profile_view(db, r.id),
                "published": bool(is_published),
                "occupancy": occupancy_percent(tables),
            }
        )
    return rows


@router.get("/public/restaurants/{slug}")
def profile(slug: str, db: DB):
    return catalog.profile_view(db, public_restaurant(db, slug).id)


@router.get("/public/restaurants/{slug}/page")
def page(slug: str, db: DB):
    row = db.get(RestaurantPage, public_restaurant(db, slug).id)
    require(row is not None and row.published_at is not None, "Página aún no publicada", 404)
    return {"html": row.published_html, "css": row.published_css, "publishedAt": timestamp(row.published_at)}


@router.get("/public/restaurants/{slug}/floor")
def live_floor(slug: str, db: DB):
    """Aforo en vivo para el perfil público: estado de cada mesa y su lugar en el plano.

    Solo expone etiqueta, lugares, estado público y geometría; nada de meseros,
    órdenes ni visitas. ``free`` = libre ahora, ``occupied`` = con clientes y
    ``unavailable`` = en limpieza o bloqueada desde Gestión."""
    rid = public_restaurant(db, slug).id
    tables = catalog.tables(db, rid)
    blocked = unavailable_ids(db, rid)
    state = {
        t.id: "unavailable" if t.id in blocked else "free" if t.status == "free" else "occupied"
        for t in tables
    }
    layout = floor.layout(db, rid)
    areas = [
        {
            "id": area["id"],
            "name": area["name"],
            "width": area["width"],
            "depth": area["depth"],
            "tables": [
                {key: placement[key] for key in ("tableId", "x", "z", "width", "depth", "rotation", "shape")}
                for placement in area["tables"]
                if placement["tableId"] in state
            ],
        }
        for area in layout["areas"]
    ]
    free = sum(value == "free" for value in state.values())
    return {
        "occupancy": occupancy_percent(tables),
        "totalTables": len(tables),
        "freeTables": free,
        "tables": [{"id": t.id, "label": t.label, "seats": t.seats, "status": state[t.id]} for t in tables],
        "areas": areas,
        "updatedAt": timestamp(utcnow()),
    }


@router.get("/public/restaurants/{slug}/availability")
def availability(slug: str, date: str, time: str, guests: int, db: DB):
    data = Slot(date=date, time=time, guests=guests)
    return [
        {"id": t.id, "label": t.label, "seats": t.seats}
        for t in reservations.available(db, public_restaurant(db, slug).id, data)
    ]


@router.post("/public/restaurants/{slug}/reservations", status_code=201)
async def reserve(slug: str, data: Booking, request: Request, db: DB):
    request.app.state.rate.check(request, "reserve")
    rid = public_restaurant(db, slug).id
    user = auth.authenticate(db, request.headers.get("authorization", ""))
    if user and user.role == "customer":
        require(user.email == data.email.lower(), "Usa el correo de tu cuenta")
    result = reservations.reserve(
        db, rid, data, request.app.state.settings, user.id if user and user.role == "customer" else None
    )
    await commit(request, db, rid, "reservations")
    return {key: value for key, value in result.items() if key != "email"}


@router.get("/public/reservations/{reservation_id}")
def confirmation(
    reservation_id: str,
    request: Request,
    db: DB,
    x_reservation_token: str | None = Header(default=None),
    token: str | None = None,
):
    request.app.state.rate.check(request, "reservation_read")
    secret = x_reservation_token if x_reservation_token is not None else token
    require(bool(secret), "Reserva no encontrada", 404)
    row = db.scalar(select(Reservation).where(Reservation.id == reservation_id, Reservation.secret == secret))
    require(row is not None, "Reserva no encontrada", 404)
    result = reservations.reservation_view(db, row)
    result.pop("email")
    return {**result, "restaurant": catalog.profile_view(db, row.restaurant_id)}


@router.post("/public/reservations/{reservation_id}/cancel")
async def cancel(reservation_id: str, data: Cancel, request: Request, db: DB):
    request.app.state.rate.check(request, "reservation_cancel")
    row = db.scalar(
        select(Reservation).where(Reservation.id == reservation_id, Reservation.secret == data.token)
    )
    require(row is not None, "Reserva no encontrada", 404)
    result = reservations.transition(db, row.restaurant_id, row.id, "cancelled")
    await commit(request, db, row.restaurant_id, "reservations")
    result.pop("email")
    return result


@router.post("/api/customer/reservations/{reservation_id}/cancel")
async def customer_cancel(reservation_id: str, request: Request, db: DB):
    user = auth.authenticate(db, request.headers.get("authorization", ""))
    auth.require_role(user, {"customer"})
    row = db.scalar(
        select(Reservation).where(Reservation.id == reservation_id, Reservation.customer_id == user.id)
    )
    require(row is not None, "Reserva no encontrada", 404)
    result = reservations.transition(db, row.restaurant_id, row.id, "cancelled")
    await commit(request, db, row.restaurant_id, "reservations")
    return result
