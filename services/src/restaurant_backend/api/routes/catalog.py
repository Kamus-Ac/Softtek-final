from fastapi import APIRouter, Request
from sqlalchemy import select

from restaurant_backend.api.dependencies import DB, CurrentUser, commit
from restaurant_backend.core.errors import require
from restaurant_backend.database.models import Product, Reservation, Restaurant, Table, User
from restaurant_backend.schemas.inputs import ProductInput, Profile, RestaurantCreate, TableInput, UserCreate
from restaurant_backend.services import auth, catalog, reservations
from restaurant_backend.services.serialization import serialize

router = APIRouter(prefix="/api/restaurants", tags=["restaurants"])


@router.get("")
def restaurants(db: DB, user: CurrentUser):
    auth.require_role(user, auth.SERVICE | auth.KITCHEN)
    query = select(Restaurant).order_by(Restaurant.name)
    if user.role != "platform_admin":
        query = query.where(Restaurant.id == user.restaurant_id)
    return [serialize(row) for row in db.scalars(query)]


@router.post("", status_code=201)
def create_restaurant(data: RestaurantCreate, db: DB, user: CurrentUser):
    auth.require_role(user, {"platform_admin"})
    row = catalog.create_restaurant(db, data)
    db.commit()
    return serialize(row)


@router.get("/{rid}")
def profile(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return serialize(catalog.restaurant(db, rid))


@router.patch("/{rid}")
async def update_profile(rid: str, data: Profile, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    result = serialize(catalog.save_profile(db, rid, data))
    await commit(request, db, rid, "profile")
    return result


@router.get("/{rid}/tables")
def tables(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return [serialize(t, exclude=("restaurant_id", "active")) for t in catalog.tables(db, rid)]


@router.post("/{rid}/tables", status_code=201)
async def create_table(rid: str, data: TableInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    row = Table(restaurant_id=rid, **data.model_dump())
    db.add(row)
    db.flush()
    result = serialize(row, exclude=("restaurant_id", "active"))
    await commit(request, db, rid, "tables")
    return result


@router.patch("/{rid}/tables/{tid}")
async def update_table(rid: str, tid: str, data: TableInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    row = catalog.table(db, rid, tid)
    oversized = db.scalar(
        select(Reservation.guests)
        .where(
            Reservation.restaurant_id == rid,
            Reservation.table_id == tid,
            Reservation.status.in_(["confirmed", "arrived"]),
            Reservation.ends_at > reservations.booking_now(),
            Reservation.guests > data.seats,
        )
        .limit(1)
    )
    require(
        oversized is None,
        "Hay una reserva pendiente que supera esa capacidad. Reasigna la reserva antes de reducirla.",
        409,
    )
    row.label, row.seats = data.label, data.seats
    await commit(request, db, rid, "tables")
    return serialize(row, exclude=("restaurant_id", "active"))


@router.delete("/{rid}/tables/{tid}")
async def delete_table(rid: str, tid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    row = catalog.table(db, rid, tid)
    pending = db.scalar(
        select(Reservation.id).where(
            Reservation.restaurant_id == rid,
            Reservation.table_id == tid,
            Reservation.status.in_(["confirmed", "arrived"]),
            Reservation.ends_at > reservations.booking_now(),
        )
    )
    require(row.status == "free" and pending is None, "La mesa tiene ocupación o reservas pendientes", 409)
    row.active = False
    await commit(request, db, rid, "tables")
    return {"ok": True}


@router.get("/{rid}/products")
def products(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid)
    return [serialize(p, exclude=("restaurant_id",)) for p in catalog.products(db, rid)]


@router.post("/{rid}/products", status_code=201)
async def create_product(rid: str, data: ProductInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    row = Product(restaurant_id=rid, **data.model_dump())
    db.add(row)
    db.flush()
    await commit(request, db, rid, "products")
    return serialize(row, exclude=("restaurant_id",))


@router.patch("/{rid}/products/{pid}")
async def update_product(rid: str, pid: str, data: ProductInput, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    row = next((p for p in catalog.products(db, rid) if p.id == pid), None)
    require(row is not None, "Producto no encontrado", 404)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    await commit(request, db, rid, "products")
    return serialize(row, exclude=("restaurant_id",))


@router.delete("/{rid}/products/{pid}")
async def delete_product(rid: str, pid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    catalog.restaurant(db, rid, lock=True)
    row = db.scalar(select(Product).where(Product.id == pid, Product.restaurant_id == rid))
    require(row is not None, "Producto no encontrado", 404)
    row.active = False
    await commit(request, db, rid, "products")
    return {"ok": True}


@router.get("/{rid}/users")
def users(rid: str, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    return [
        serialize(row, exclude=("password_hash", "restaurant_id"))
        for row in db.scalars(select(User).where(User.restaurant_id == rid).order_by(User.name))
    ]


@router.post("/{rid}/users", status_code=201)
async def create_user(rid: str, data: UserCreate, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    row = auth.register(db, data, rid, data.role)
    await commit(request, db, rid, "users")
    return serialize(row, exclude=("password_hash", "restaurant_id"))


@router.delete("/{rid}/users/{uid}")
async def disable_user(rid: str, uid: str, request: Request, db: DB, user: CurrentUser):
    auth.authorize(user, rid, auth.MANAGE)
    require(uid != user.id, "No puedes desactivar tu propia cuenta")
    row = db.scalar(select(User).where(User.id == uid, User.restaurant_id == rid))
    require(row is not None, "Usuario no encontrado", 404)
    if row.role == "gerente" and row.active:
        managers = db.scalars(
            select(User.id).where(User.restaurant_id == rid, User.role == "gerente", User.active.is_(True))
        ).all()
        require(len(managers) > 1, "No puedes desactivar al último gerente", 409)
    row.active = False
    await commit(request, db, rid, "users")
    return {"ok": True}
