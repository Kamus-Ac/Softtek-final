"""Group sold units into bills without duplicating kitchen orders or inventory."""

import hashlib
import json
from collections import Counter

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import utcnow
from restaurant_backend.database.models import Order, Table, TableVisit
from restaurant_backend.modules.ordering import history
from restaurant_backend.modules.ordering.accounts_models import AccountEvent, AccountLayout
from restaurant_backend.modules.ordering.models import OrderState
from restaurant_backend.services import catalog, orders
from restaurant_backend.services.serialization import serialize


def visit(db, rid, vid, active=False):
    row = db.scalar(select(TableVisit).where(TableVisit.id == vid, TableVisit.restaurant_id == rid))
    require(row is not None, "Visita no encontrada", 404)
    if active:
        require(row.closed_at is None, "La visita ya está cerrada", 409)
    return row


def view(db, rid, vid):
    from restaurant_backend.modules.ordering.payments import balances

    current = visit(db, rid, vid)
    table = db.scalar(select(Table).where(Table.id == current.table_id, Table.restaurant_id == rid))
    require(table is not None, "Mesa no encontrada", 404)
    rows = db.scalars(
        select(Order)
        .join(OrderState, OrderState.order_id == Order.id)
        .where(
            Order.restaurant_id == rid,
            OrderState.restaurant_id == rid,
            OrderState.visit_id == vid,
            Order.status != "cancelled",
        )
        .order_by(Order.id)
    ).all()
    documents = [orders.order_view(db, row) for row in rows]
    lines = {
        line["id"]: {**line, "orderId": order["id"], "status": order["status"]}
        for order in documents
        for line in order["items"]
    }
    complete = all(order["items"] for order in documents)
    total = sum(order["totalCents"] for order in documents)
    require(
        not complete or sum(line["quantity"] * line["priceCents"] for line in lines.values()) == total,
        "El desglose no coincide con los pedidos registrados",
        409,
    )
    state = db.get(AccountLayout, vid)
    require(state is None or state.restaurant_id == rid, "Cuenta no encontrada", 404)
    groups = (
        json.loads(state.document_json)
        if state
        else [{"id": "main", "label": "Cuenta principal", "lines": []}]
    )
    assigned = Counter()
    projected = []
    # Removed/cancelled/transferred lines leave the view; snapshots remain in audit events.
    for group in groups:
        entries = []
        for entry in group["lines"]:
            item = lines.get(entry["itemId"])
            if item is not None:
                available = item["quantity"] - assigned[item["id"]]
                qty = min(entry["quantity"], available)
                if qty > 0:
                    entries.append({"itemId": item["id"], "quantity": qty})
                    assigned[item["id"]] += qty
        projected.append({"id": group["id"], "label": group["label"], "lines": entries})
    for item in lines.values():
        remaining = item["quantity"] - assigned[item["id"]]
        if remaining:
            projected[0]["lines"].append({"itemId": item["id"], "quantity": remaining})
    for group in projected:
        group["totalCents"] = sum(
            lines[line["itemId"]]["priceCents"] * line["quantity"] for line in group["lines"]
        )
    token = hashlib.sha256(
        json.dumps(documents, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    ).hexdigest()
    events = db.scalars(
        select(AccountEvent)
        .where(AccountEvent.restaurant_id == rid, AccountEvent.visit_id == vid)
        .order_by(AccountEvent.occurred_at, AccountEvent.id)
    )
    return {
        "visitId": vid,
        "tableId": table.id,
        "tableLabel": table.label,
        "closed": current.closed_at is not None,
        "revision": state.revision if state else 0,
        "ordersToken": token,
        "orders": [{"id": order["id"], "revision": order["revision"]} for order in documents],
        "complete": complete,
        "lines": list(lines.values()),
        "accounts": projected,
        "totalCents": total,
        "events": [
            {
                **serialize(event, exclude=("restaurant_id", "document_json")),
                "details": json.loads(event.document_json),
            }
            for event in events
        ],
        **balances(db, rid, vid, projected, current.closed_at is not None),
    }


def record(db, rid, vid, actor, kind, reason, document):
    db.add(
        AccountEvent(
            restaurant_id=rid,
            visit_id=vid,
            actor_id=actor.id,
            actor_name=actor.name,
            kind=kind,
            reason=reason,
            document_json=json.dumps(document, ensure_ascii=False),
        )
    )
    db.flush()


def save(db, rid, vid, data, actor):
    from restaurant_backend.modules.ordering.payments import guard_changes

    catalog.restaurant(db, rid, lock=True)
    visit(db, rid, vid, active=True)
    current = view(db, rid, vid)
    guard_changes(db, rid, vid)
    require(current["complete"], "Hay pedidos anteriores sin líneas: no se puede dividir esta cuenta", 409)
    require(
        current["revision"] == data.expected_revision
        and current["ordersToken"] == data.expected_orders_token,
        "La cuenta o los pedidos cambiaron. Consulta de nuevo antes de guardar.",
        409,
    )
    sold = {line["id"]: line["quantity"] for line in current["lines"]}
    assigned = Counter()
    for account in data.accounts:
        for line in account.lines:
            require(line.item_id in sold, "La línea no pertenece a esta visita", 409)
            assigned[line.item_id] += line.quantity
    require(
        dict(assigned) == sold, "Reparte exactamente las cantidades vendidas; no dupliques ni omitas líneas"
    )
    state = db.get(AccountLayout, vid)
    if state is None:
        state = AccountLayout(visit_id=vid, restaurant_id=rid, revision=0, document_json="[]")
        db.add(state)
    state.revision += 1
    groups = [account.model_dump(by_alias=True) for account in data.accounts]
    state.document_json = json.dumps(groups, ensure_ascii=False)
    db.flush()
    record(
        db,
        rid,
        vid,
        actor,
        "accounts-saved",
        data.reason.strip(),
        {
            "before": current["accounts"],
            "after": groups,
            "lines": current["lines"],
            "revision": state.revision,
        },
    )
    return view(db, rid, vid)


def transfer(db, rid, oid, data, actor):
    from restaurant_backend.modules.ordering.payments import guard_changes

    catalog.restaurant(db, rid, lock=True)
    order = db.scalar(select(Order).where(Order.id == oid, Order.restaurant_id == rid))
    require(order is not None, "Pedido no encontrado", 404)
    history.check_revision(db, order, data.expected_revision)
    require(
        order.status not in {"paid", "cancelled"}, "No se puede trasladar un pedido pagado o cancelado", 409
    )
    require(order.table_id != data.destination_table_id, "Elige una mesa diferente")
    state = db.get(OrderState, oid)
    require(
        state is not None and state.visit_id is not None, "El pedido no tiene una visita identificada", 409
    )
    source = visit(db, rid, state.visit_id, active=True)
    guard_changes(db, rid, source.id)
    require(source.table_id == order.table_id, "La mesa del pedido no coincide con su visita", 409)
    before = orders.order_view(db, order)
    target = orders.ensure_visit(db, rid, data.destination_table_id)
    destination = db.scalar(
        select(TableVisit).where(
            TableVisit.restaurant_id == rid,
            TableVisit.table_id == target.id,
            TableVisit.closed_at.is_(None),
        )
    )
    require(destination is not None, "Visita de destino no disponible", 409)
    guard_changes(db, rid, destination.id)
    order.table_id = target.id
    order.updated_at = utcnow()
    state.visit_id = destination.id
    reason = f"Traslado {before['tableLabel']} → {target.label}. {data.reason.strip()}"
    history.record(db, order, order.status, actor, reason[:500])
    if target.status != "bill":
        target.status = "ordered"
    original = catalog.table(db, rid, source.table_id)
    if original.status == "ordered" and not db.scalar(
        select(Order.id).where(
            Order.restaurant_id == rid,
            Order.table_id == original.id,
            Order.status.not_in(["paid", "cancelled"]),
        )
    ):
        original.status = "occupied"
    db.flush()
    snapshot = {
        "orderId": oid,
        "fromTableId": original.id,
        "fromTableLabel": original.label,
        "fromVisitId": source.id,
        "toTableId": target.id,
        "toTableLabel": target.label,
        "toVisitId": destination.id,
        "items": before["items"],
        "totalCents": before["totalCents"],
    }
    for vid in (source.id, destination.id):
        record(db, rid, vid, actor, "order-transferred", data.reason.strip(), snapshot)
    return orders.order_view(db, order)
