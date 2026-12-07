from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import OrderItem, Product

from .models import ProductStock


def sold_out_ids(db, rid):
    return set(
        db.scalars(
            select(ProductStock.product_id).where(
                ProductStock.restaurant_id == rid,
                ProductStock.tracked.is_(True),
                ProductStock.quantity <= 0,
            )
        )
    )


def view(db, rid):
    stock = {
        row.product_id: row
        for row in db.scalars(select(ProductStock).where(ProductStock.restaurant_id == rid))
    }
    result = []
    for product in db.scalars(
        select(Product).where(Product.restaurant_id == rid).order_by(Product.category, Product.name)
    ):
        row = stock.get(product.id)
        tracked = bool(row and row.tracked)
        quantity = row.quantity if row else 0
        threshold = row.low_threshold if row else 5
        result.append(
            {
                "productId": product.id,
                "name": product.name,
                "category": product.category,
                "active": product.active,
                "tracked": tracked,
                "quantity": quantity,
                "lowThreshold": threshold,
                "status": "untracked"
                if not tracked
                else "sold_out"
                if quantity <= 0
                else "low"
                if quantity <= threshold
                else "ok",
                "updatedAt": row.updated_at.isoformat() if row else None,
            }
        )
    return result


def save(db, rid, pid, data, user):
    product = db.scalar(select(Product).where(Product.id == pid, Product.restaurant_id == rid))
    require(product is not None, "Producto no encontrado", 404)
    row = db.get(ProductStock, pid)
    if row is None:
        row = ProductStock(product_id=pid, restaurant_id=rid)
        db.add(row)
    row.tracked, row.quantity, row.low_threshold = data.tracked, data.quantity, data.low_threshold
    row.updated_at, row.updated_by = utcnow(), user.id
    db.flush()
    return next(item for item in view(db, rid) if item["productId"] == pid)


def _locked(db, rid, product_ids):
    if not product_ids:
        return {}
    return {
        row.product_id: row
        for row in db.scalars(
            select(ProductStock)
            .where(
                ProductStock.restaurant_id == rid,
                ProductStock.product_id.in_(product_ids),
                ProductStock.tracked.is_(True),
            )
            .with_for_update()
        )
    }


def consume(db, rid, lines):
    """Descuenta existencias de las líneas (producto, cantidad, nombre) de un pedido nuevo."""
    needed = {}
    names = {}
    for product_id, quantity, name in lines:
        needed[product_id] = needed.get(product_id, 0) + quantity
        names[product_id] = name
    stock = _locked(db, rid, list(needed))
    for product_id, row in stock.items():
        require(
            row.quantity >= needed[product_id],
            f"Sin existencias suficientes de {names[product_id]} (quedan {row.quantity})",
            409,
        )
    for product_id, row in stock.items():
        row.quantity -= needed[product_id]
        row.updated_at = utcnow()


def restock_order(db, rid, order_id):
    """Devuelve a existencias las unidades de un pedido cancelado."""
    lines = db.scalars(select(OrderItem).where(OrderItem.order_id == order_id)).all()
    stock = _locked(db, rid, list({line.product_id for line in lines}))
    for line in lines:
        row = stock.get(line.product_id)
        if row is not None:
            row.quantity += line.quantity
            row.updated_at = utcnow()
