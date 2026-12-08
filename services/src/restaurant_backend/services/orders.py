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
from restaurant_backend.modules.inventory import service as inventory
from restaurant_backend.modules.kitchen import production
from restaurant_backend.modules.ordering import history
from restaurant_backend.modules.ordering import service as ordering
from restaurant_backend.modules.ordering.models import OrderState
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


def order_view(db, order, context=None):
    table = context["tables"].get(order.table_id) if context is not None else db.get(Table, order.table_id)
    require(table is not None and table.restaurant_id == order.restaurant_id, "Mesa no encontrada", 404)
    details = (
        context["details"]
        if context is not None
        else ordering.line_details(db, order.restaurant_id, order.id)
    )
    state = context["states"].get(order.id) if context is not None else db.get(OrderState, order.id)
    require(state is None or state.restaurant_id == order.restaurant_id, "Pedido no encontrado", 404)
    lines = (
        context["items"].get(order.id, [])
        if context is not None
        else db.scalars(
            select(OrderItem).where(
                OrderItem.order_id == order.id, OrderItem.restaurant_id == order.restaurant_id
            )
        )
    )
    lines = list(lines)
    return {
        **serialize(order, exclude=("restaurant_id",)),
        "production": production.view(
            db, order, lines, details, context.get("production") if context else None
        ),
        "tableLabel": table.label,
        "revision": state.revision if state else 0,
        "visitId": state.visit_id if state else None,
        "items": [
            {
                **serialize(line, exclude=("restaurant_id", "order_id")),
                **details.get(line.id, {"notes": "", "choices": []}),
            }
            for line in sorted(
                lines,
                key=lambda item: (details.get(item.id, {}).get("position", 0), item.id),
            )
        ],
    }


def orders(db, rid):
    rows = db.scalars(select(Order).where(Order.restaurant_id == rid).order_by(Order.created_at.desc())).all()
    if not rows:
        return []
    items = {}
    for item in db.scalars(select(OrderItem).where(OrderItem.restaurant_id == rid)):
        items.setdefault(item.order_id, []).append(item)
    context = {
        "tables": {table.id: table for table in db.scalars(select(Table).where(Table.restaurant_id == rid))},
        "states": {
            state.order_id: state
            for state in db.scalars(select(OrderState).where(OrderState.restaurant_id == rid))
        },
        "details": ordering.line_details(db, rid),
        "items": items,
        "production": production.states(db, rid),
    }
    return [order_view(db, row, context) for row in rows]


def create_order(db, rid, data, actor=None):
    catalog.restaurant(db, rid, lock=True)
    existing = history.replay(db, rid, data, actor)
    if existing is not None:
        return {**order_view(db, existing), "replayed": True}
    lines = ordering.resolve_lines(db, rid, data.items)
    inventory.consume(
        db, rid, [(line["product"].id, line["quantity"], line["product"].name) for line in lines]
    )
    ensure_visit(db, rid, data.table_id)
    total = sum(line["unit"] * line["quantity"] for line in lines)
    order = Order(
        restaurant_id=rid,
        table_id=data.table_id,
        item=", ".join(
            line["product"].name
            + (
                " (" + " · ".join(choice["name"] for choice in line["snapshot"]["choices"]) + ")"
                if line["snapshot"]["choices"]
                else ""
            )
            + " × "
            + str(line["quantity"])
            for line in lines
        ),
        quantity=sum(line.quantity for line in data.items),
        total_cents=total,
        notes=data.notes,
    )
    db.add(order)
    db.flush()
    items = [
        OrderItem(
            restaurant_id=rid,
            order_id=order.id,
            product_id=line["product"].id,
            name=line["product"].name,
            quantity=line["quantity"],
            price_cents=line["unit"],
        )
        for line in lines
    ]
    db.add_all(items)
    db.flush()
    for item, line in zip(items, lines, strict=True):
        ordering.save_line_details(db, rid, item.id, line["snapshot"])
    attended(db, rid, data.table_id)
    catalog.table(db, rid, data.table_id).status = "ordered"
    visit = db.scalar(
        select(TableVisit).where(
            TableVisit.restaurant_id == rid,
            TableVisit.table_id == data.table_id,
            TableVisit.closed_at.is_(None),
        )
    )
    history.record(db, order, None, actor, visit_id=visit.id if visit else None)
    history.save_receipt(db, rid, data, order.id, actor)
    db.flush()
    return order_view(db, order)


def transition(db, rid, oid, status, user, expected_revision=None, reason=""):
    catalog.restaurant(db, rid, lock=True)
    row = db.scalar(select(Order).where(Order.id == oid, Order.restaurant_id == rid))
    require(row is not None, "Pedido no encontrado", 404)
    auth.require_role(user, auth.SERVICE if status in {"served", "cancelled"} else auth.KITCHEN)
    history.check_revision(db, row, expected_revision)
    transitions = {
        "new": {"preparing", "cancelled"},
        "preparing": {"ready", "cancelled"},
        "ready": {"served"},
    }
    require(status in transitions.get(row.status, set()), "Cambio de estado de pedido no permitido", 409)
    if status == "cancelled":
        from restaurant_backend.modules.ordering.payments import guard_changes

        require(bool(reason.strip()), "Indica el motivo de cancelación")
        require(
            not production.has_served(db, row), "No se puede cancelar un pedido con entregas parciales", 409
        )
        state = db.get(OrderState, oid)
        guard_changes(db, rid, state.visit_id if state else None)
        inventory.restock_order(db, rid, row.id)
    old_status = row.status
    if status in {"preparing", "ready", "served"}:
        production.bulk(db, row, status, user)
    row.status, row.updated_at = status, utcnow()
    history.record(db, row, old_status, user, reason.strip())
    if status == "served":
        attended(db, rid, row.table_id)
    db.flush()
    return order_view(db, row)


def table_action(db, rid, tid, action, actor=None):
    catalog.restaurant(db, rid, lock=True)
    row = catalog.table(db, rid, tid)
    if action == "occupy":
        require(row.status == "free", "La mesa ya está ocupada", 409)
        ensure_visit(db, rid, tid)
    elif action == "request-bill":
        require(row.status != "free", "La mesa está libre", 409)
        row.status = "bill"
    elif action == "checkout":
        from restaurant_backend.modules.ordering.payments import checkout_mode

        require(row.status != "free", "La mesa ya está libre", 409)
        payment_mode = checkout_mode(db, rid, tid)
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
            old_status = order.status
            order.status, order.updated_at = "paid", utcnow()
            history.record(db, order, old_status, actor, "Liquidación demo de la mesa " + row.label)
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
            "paymentMode": payment_mode,
            "table": serialize(row, exclude=("restaurant_id", "active")),
        }
    else:
        require(False, "Acción desconocida", 404)
    db.flush()
    return serialize(row, exclude=("restaurant_id", "active"))
