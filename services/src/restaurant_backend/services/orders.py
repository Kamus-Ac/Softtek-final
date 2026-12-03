from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import (
    Order,
    OrderItem,
    Reservation,
    Table,
    TableVisit,
    VisionEvent,
    VisionState,
)
from restaurant_backend.modules.floor.availability import require_ready
from restaurant_backend.services import auth, catalog
from restaurant_backend.services.serialization import serialize


def ensure_visit(db, rid, tid):
    row = catalog.table(db, rid, tid)
    require_ready(db, rid, tid)
    visit = db.scalar(
        select(TableVisit).where(
            TableVisit.restaurant_id == rid, TableVisit.table_id == tid, TableVisit.closed_at.is_(None)
        )
    )
    if not visit:
        visit = TableVisit(restaurant_id=rid, table_id=tid)
        db.add(visit)
    row.occupied_at = row.occupied_at or utcnow()
    row.last_service_at = row.last_service_at or utcnow()
    if row.status == "free":
        row.status = "occupied"
    db.flush()
    return row


def attended(db, rid, tid):
    row = catalog.table(db, rid, tid)
    row.last_service_at = utcnow()
    for visit in db.scalars(
        select(TableVisit).where(
            TableVisit.restaurant_id == rid, TableVisit.table_id == tid, TableVisit.closed_at.is_(None)
        )
    ):
        visit.first_service_at = visit.first_service_at or utcnow()
    for event in db.scalars(
        select(VisionEvent).where(
            VisionEvent.restaurant_id == rid,
            VisionEvent.table_id == tid,
            VisionEvent.acknowledged_at.is_(None),
        )
    ):
        event.acknowledged_at = utcnow()
    state = db.get(VisionState, (rid, tid))
    if state:
        state.elapsed_seconds = 0


def order_view(db, order):
    table = db.get(Table, order.table_id)
    require(table is not None and table.restaurant_id == order.restaurant_id, "Mesa no encontrada", 404)
    return {
        **serialize(order, exclude=("restaurant_id", "updated_at")),
        "tableLabel": table.label,
        "items": [
            serialize(line, exclude=("id", "restaurant_id", "order_id"))
            for line in db.scalars(select(OrderItem).where(OrderItem.order_id == order.id))
        ],
    }


def orders(db, rid):
    return [
        order_view(db, row)
        for row in db.scalars(
            select(Order).where(Order.restaurant_id == rid).order_by(Order.created_at.desc())
        )
    ]


def create_order(db, rid, data):
    catalog.restaurant(db, rid, lock=True)
    ensure_visit(db, rid, data.table_id)
    available = {p.id: p for p in catalog.products(db, rid, True)}
    require(all(line.product_id in available for line in data.items), "Producto no disponible")
    total = sum(available[line.product_id].price_cents * line.quantity for line in data.items)
    order = Order(
        restaurant_id=rid,
        table_id=data.table_id,
        item=", ".join(available[line.product_id].name + " × " + str(line.quantity) for line in data.items),
        quantity=sum(line.quantity for line in data.items),
        total_cents=total,
        notes=data.notes,
    )
    db.add(order)
    db.flush()
    for line in data.items:
        product = available[line.product_id]
        db.add(
            OrderItem(
                restaurant_id=rid,
                order_id=order.id,
                product_id=product.id,
                name=product.name,
                quantity=line.quantity,
                price_cents=product.price_cents,
            )
        )
    attended(db, rid, data.table_id)
    catalog.table(db, rid, data.table_id).status = "ordered"
    db.flush()
    return order_view(db, order)


def transition(db, rid, oid, status, user):
    catalog.restaurant(db, rid, lock=True)
    row = db.scalar(select(Order).where(Order.id == oid, Order.restaurant_id == rid))
    require(row is not None, "Pedido no encontrado", 404)
    transitions = {
        "new": {"preparing", "cancelled"},
        "preparing": {"ready", "cancelled"},
        "ready": {"served"},
    }
    require(status in transitions.get(row.status, set()), "Cambio de estado de pedido no permitido", 409)
    auth.require_role(user, auth.SERVICE if status in {"served", "cancelled"} else auth.KITCHEN)
    row.status, row.updated_at = status, utcnow()
    if status == "served":
        attended(db, rid, row.table_id)
    db.flush()
    return order_view(db, row)


def table_action(db, rid, tid, action):
    catalog.restaurant(db, rid, lock=True)
    row = catalog.table(db, rid, tid)
    if action == "occupy":
        require(row.status == "free", "La mesa ya está ocupada", 409)
        ensure_visit(db, rid, tid)
    elif action == "request-bill":
        require(row.status != "free", "La mesa está libre", 409)
        row.status = "bill"
    elif action == "checkout":
        require(row.status != "free", "La mesa ya está libre", 409)
        unpaid = db.scalars(
            select(Order).where(
                Order.restaurant_id == rid, Order.table_id == tid, Order.status.not_in(["paid", "cancelled"])
            )
        ).all()
        require(
            all(o.status == "served" for o in unpaid),
            "Entrega o cancela todos los pedidos antes de cobrar",
            409,
        )
        for order in unpaid:
            order.status, order.updated_at = "paid", utcnow()
        row.status, row.occupied_at, row.last_service_at = "free", None, None
        for visit in db.scalars(
            select(TableVisit).where(
                TableVisit.restaurant_id == rid, TableVisit.table_id == tid, TableVisit.closed_at.is_(None)
            )
        ):
            visit.closed_at = utcnow()
        for reservation in db.scalars(
            select(Reservation).where(
                Reservation.restaurant_id == rid, Reservation.table_id == tid, Reservation.status == "arrived"
            )
        ):
            reservation.status = "completed"
        for event in db.scalars(
            select(VisionEvent).where(
                VisionEvent.restaurant_id == rid,
                VisionEvent.table_id == tid,
                VisionEvent.acknowledged_at.is_(None),
            )
        ):
            event.acknowledged_at = utcnow()
        state = db.get(VisionState, (rid, tid))
        if state:
            db.delete(state)
        db.flush()
        return {
            "totalCents": sum(o.total_cents for o in unpaid),
            "paymentMode": "demo-cash",
            "table": serialize(row, exclude=("restaurant_id", "active")),
        }
    else:
        require(False, "Acción desconocida", 404)
    db.flush()
    return serialize(row, exclude=("restaurant_id", "active"))
