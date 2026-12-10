from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.database.models import (
    Product,
    ProductImage,
    Restaurant,
    RestaurantImage,
    RestaurantPage,
    Table,
)
from restaurant_backend.services.serialization import serialize


def restaurant(db, rid, *, lock=False):
    query = select(Restaurant).where(Restaurant.id == rid)
    if lock:
        query = query.with_for_update()
    row = db.scalar(query)
    require(row is not None, "Restaurante no encontrado", 404)
    return row


def table(db, rid, tid):
    row = db.scalar(select(Table).where(Table.id == tid, Table.restaurant_id == rid, Table.active.is_(True)))
    require(row is not None, "Mesa no encontrada", 404)
    return row


def tables(db, rid):
    return db.scalars(
        select(Table).where(Table.restaurant_id == rid, Table.active.is_(True)).order_by(Table.label)
    ).all()


def products(db, rid, active=False):
    query = select(Product).where(Product.restaurant_id == rid)
    if active:
        from restaurant_backend.modules.inventory.service import sold_out_ids

        query = query.where(Product.active.is_(True))
        sold_out = sold_out_ids(db, rid)
        if sold_out:
            query = query.where(Product.id.not_in(sold_out))
    return db.scalars(query.order_by(Product.category, Product.name)).all()


def image_url(db, rid):
    row = db.get(RestaurantImage, rid)
    return row.url if row else ""


def restaurant_view(db, row, *, exclude=()):
    """El restaurante serializado más su foto de portada (``imageUrl``)."""
    return {**serialize(row, exclude=exclude), "imageUrl": image_url(db, row.id)}


def save_image(db, rid, url):
    current = db.get(RestaurantImage, rid)
    if not url:
        if current:
            db.delete(current)
    elif current:
        current.url = url
    else:
        db.add(RestaurantImage(restaurant_id=rid, url=url))


def product_views(db, rows, *, exclude=("restaurant_id",)):
    """Productos serializados con su foto (``imageUrl``, vacía = ícono)."""
    ids = [row.id for row in rows]
    photos = (
        dict(
            db.execute(
                select(ProductImage.product_id, ProductImage.url).where(ProductImage.product_id.in_(ids))
            ).all()
        )
        if ids
        else {}
    )
    return [{**serialize(row, exclude=exclude), "imageUrl": photos.get(row.id, "")} for row in rows]


def save_product_image(db, pid, url):
    current = db.get(ProductImage, pid)
    if not url:
        if current:
            db.delete(current)
    elif current:
        current.url = url
    else:
        db.add(ProductImage(product_id=pid, url=url))


def profile_view(db, rid):
    row = restaurant(db, rid)
    return {
        **restaurant_view(db, row, exclude=("threshold_seconds", "active")),
        "menu": product_views(db, products(db, rid, True), exclude=("restaurant_id", "active")),
    }


def save_profile(db, rid, data):
    row = restaurant(db, rid, lock=True)
    changes = data.model_dump(exclude_unset=True, exclude_none=True)
    if "image_url" in changes:
        save_image(db, rid, changes.pop("image_url"))
    opening, closing = (
        changes.get("opening_time", row.opening_time),
        changes.get("closing_time", row.closing_time),
    )
    require(opening < closing, "Horario inválido")
    require(
        changes.get("slug", row.slug) not in {"reserva", "cuenta", "restaurantes"},
        "Dirección pública inválida",
    )
    for key, value in changes.items():
        setattr(row, key, value)
    db.flush()
    return row


def create_restaurant(db, data):
    row = Restaurant(name=data.name, slug=data.slug, city=data.city)
    db.add(row)
    db.flush()
    save_profile(db, row.id, data)
    db.add(
        RestaurantPage(
            restaurant_id=row.id,
            draft_json='{"pages":[{"component":"<section><h1>Bienvenidos</h1></section>"}]}',
            draft_html="<section><h1>Bienvenidos</h1></section>",
            draft_css="",
        )
    )
    db.flush()
    return row
