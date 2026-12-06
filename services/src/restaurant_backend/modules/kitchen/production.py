"""Track dishes and sold extras without changing commercial quantities or totals."""

import json

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.database.models import Order, OrderItem, TableVisit
from restaurant_backend.modules.ordering import history
from restaurant_backend.modules.ordering.models import OrderState
from restaurant_backend.services import auth, catalog
from restaurant_backend.services.serialization import serialize

from .production_models import KitchenActionEvent, KitchenLineState


def components(items, details):
    result = []
    for item in sorted(items, key=lambda row: (details.get(row.id, {}).get("position", 0), row.id)):
        result.append({"item": item, "id": "base", "name": item.name, "kind": "dish"})
        for choice in details.get(item.id, {}).get("choices", []):
            if choice.get("kind") == "extra":
                result.append(
                    {
                        "item": item,
                        "id": "extra-" + choice["id"],
                        "name": item.name + " · " + choice["name"],
                        "kind": "extra",
                    }
                )
    return result


def states(db, rid, oid=None):
    query = select(KitchenLineState).where(KitchenLineState.restaurant_id == rid)
    if oid is not None:
        query = query.where(KitchenLineState.order_id == oid)
    return {(row.item_id, row.component_id): row for row in db.scalars(query)}


def line_view(component, state, status, details):
    item = component["item"]
    default = {"preparing": 0, "ready": 0, "served": 0}
    if status in default:
        default[status] = item.quantity
    elif status == "paid":
        default["served"] = item.quantity
    counts = {key: getattr(state, key) if state else value for key, value in default.items()}
    require(sum(counts.values()) <= item.quantity, "Las unidades de Cocina no coinciden con la venta", 409)
    return {
        "itemId": item.id,
        "componentId": component["id"],
        "componentName": component["name"],
        "componentKind": component["kind"],
        "quantity": item.quantity,
        "pending": item.quantity - sum(counts.values()),
        **counts,
        "stationLabel": state.station_label
        if state
        else details.get(item.id, {}).get("kitchen", {}).get("stationLabel"),
        "startedAt": timestamp(state.started_at) if state and state.started_at else None,
        "readyAt": timestamp(state.ready_at) if state and state.ready_at else None,
        "servedAt": timestamp(state.served_at) if state and state.served_at else None,
    }


def view(db, order, items, details, saved=None):
    if not items:
        return None
    saved = states(db, order.restaurant_id, order.id) if saved is None else saved
    units = components(items, details)
    lines = [
        line_view(unit, saved.get((unit["item"].id, unit["id"])), order.status, details) for unit in units
    ]
    starts = [line["startedAt"] for line in lines if line["startedAt"]]
    return {
        "lines": lines,
        "tracked": any((unit["item"].id, unit["id"]) in saved for unit in units),
        "soldQuantity": sum(item.quantity for item in items),
        "hasLegacyOptions": any(
            choice.get("kind") not in {"variant", "extra"}
            for item in items
            for choice in details.get(item.id, {}).get("choices", [])
        ),
        **{
            name: sum(line[name] for line in lines)
            for name in ("pending", "preparing", "ready", "served", "quantity")
        },
        "startedAt": min(starts) if starts else None,
    }


def initialize(db, order):
    from restaurant_backend.modules.ordering.service import line_details

    items = list(
        db.scalars(
            select(OrderItem).where(
                OrderItem.order_id == order.id, OrderItem.restaurant_id == order.restaurant_id
            )
        )
    )
    require(bool(items), "Pedido anterior sin unidades desglosadas", 409)
    saved = states(db, order.restaurant_id, order.id)
    details = line_details(db, order.restaurant_id, order.id)
    units = components(items, details)
    for unit in units:
        key = (unit["item"].id, unit["id"])
        if key not in saved:
            data = line_view(unit, None, order.status, details)
            saved[key] = KitchenLineState(
                item_id=key[0],
                component_id=key[1],
                restaurant_id=order.restaurant_id,
                order_id=order.id,
                preparing=data["preparing"],
                ready=data["ready"],
                served=data["served"],
                station_label=data["stationLabel"],
            )
            db.add(saved[key])
    return items, units, saved, details


def event(db, order, component, actor, action, quantity, reason, before, after):
    if actor is None:
        return
    db.add(
        KitchenActionEvent(
            restaurant_id=order.restaurant_id,
            order_id=order.id,
            item_id=component["item"].id,
            component_id=component["id"],
            actor_id=actor.id,
            actor_name=actor.name,
            order_revision=history.check_revision(db, order, None) + 1,
            action=action,
            quantity=quantity,
            reason=reason,
            before_json=json.dumps(before, ensure_ascii=False),
            after_json=json.dumps(after, ensure_ascii=False),
        )
    )


def completion_times(state, before, status, quantity):
    if (
        status == "ready"
        and state.ready + state.served == quantity
        and before["ready"] + before["served"] < quantity
    ):
        state.ready_at = utcnow()
    if status == "served" and state.served == quantity and before["served"] < quantity:
        state.served_at = utcnow()


def bulk(db, order, status, actor):
    # Older clients explicitly act on the whole remaining order.
    items = list(
        db.scalars(
            select(OrderItem).where(
                OrderItem.order_id == order.id, OrderItem.restaurant_id == order.restaurant_id
            )
        )
    )
    if not items:
        return
    items, units, saved, details = initialize(db, order)
    for unit in units:
        item = unit["item"]
        state = saved[(item.id, unit["id"])]
        before = line_view(unit, state, order.status, details)
        if status == "preparing":
            state.preparing = item.quantity - state.ready - state.served
            state.started_at = state.started_at or utcnow()
        elif status == "ready":
            state.preparing, state.ready = 0, item.quantity - state.served
        elif status == "served":
            state.preparing, state.ready, state.served = 0, 0, item.quantity
        completion_times(state, before, status, item.quantity)
        after = line_view(unit, state, order.status, details)
        moved = after[status] - before[status]
        if moved > 0:
            event(
                db,
                order,
                unit,
                actor,
                "bulk-" + status,
                moved,
                "Acción sobre el pedido completo",
                before,
                after,
            )


def has_served(db, order):
    return any(state.served > 0 for state in states(db, order.restaurant_id, order.id).values())


def change(db, rid, oid, iid, data, actor):
    from restaurant_backend.services.orders import attended, order_view

    catalog.restaurant(db, rid, lock=True)
    order = db.scalar(select(Order).where(Order.id == oid, Order.restaurant_id == rid))
    require(order is not None, "Pedido no encontrado", 404)
    auth.require_role(
        actor,
        auth.MANAGE if data.action == "recover" else auth.SERVICE if data.action == "serve" else auth.KITCHEN,
    )
    history.check_revision(db, order, data.expected_revision)
    require(order.status not in {"paid", "cancelled"}, "El pedido ya está cerrado", 409)
    version = db.get(OrderState, oid)
    visit = db.get(TableVisit, version.visit_id) if version and version.visit_id else None
    require(visit is None or visit.closed_at is None, "La visita ya está cerrada", 409)
    if data.action == "recover":
        require(visit is not None, "La corrección requiere una visita conocida y abierta", 409)
    items, units, saved, details = initialize(db, order)
    unit = next(
        (entry for entry in units if entry["item"].id == iid and entry["id"] == data.component_id), None
    )
    require(unit is not None, "La preparación no pertenece a este pedido", 404)
    item = unit["item"]
    state = saved[(iid, data.component_id)]
    before = line_view(unit, state, order.status, details)
    if data.action == "recover":
        source = data.from_status
        require(data.quantity <= before[source], "La cantidad a corregir cambió. Consulta el ticket.", 409)
        setattr(state, source, getattr(state, source) - data.quantity)
        target = {"served": "ready", "ready": "preparing", "preparing": None}[source]
        if target:
            setattr(state, target, getattr(state, target) + data.quantity)
        if state.preparing + state.ready + state.served == 0:
            state.started_at = None
        if state.ready + state.served < item.quantity:
            state.ready_at = None
        if state.served < item.quantity:
            state.served_at = None
        label = (
            "Corrección de "
            + {"served": "entrega", "ready": "listo", "preparing": "preparación"}[source]
            + ": "
            + str(data.quantity)
            + " × "
            + unit["name"]
        )
    elif data.action == "station":
        require(state.served < item.quantity, "La línea ya fue entregada", 409)
        require(state.station_label != data.station_label, "La estación ya tiene ese valor", 409)
        state.station_label = data.station_label
        label = "Cambio de estación"
    else:
        source = {"prepare": "pending", "ready": "preparing", "serve": "ready"}[data.action]
        target = {"prepare": "preparing", "ready": "ready", "serve": "served"}[data.action]
        require(data.quantity <= before[source], "La cantidad disponible cambió. Consulta el ticket.", 409)
        if source != "pending":
            setattr(state, source, getattr(state, source) - data.quantity)
        setattr(state, target, getattr(state, target) + data.quantity)
        if data.action == "prepare":
            state.started_at = state.started_at or utcnow()
        label = (
            {"prepare": "Preparación", "ready": "Unidades listas", "serve": "Entrega parcial"}[data.action]
            + " de "
            + str(data.quantity)
            + " × "
            + unit["name"]
        )
    completion_times(state, before, "served" if data.action == "serve" else data.action, item.quantity)
    after = line_view(unit, state, order.status, details)
    reason = data.reason.strip() or label
    event(
        db,
        order,
        unit,
        actor,
        data.action,
        0 if data.action == "station" else data.quantity,
        reason,
        before,
        after,
    )
    summary = view(db, order, items, details, saved)
    old = order.status
    order.status = (
        "served"
        if summary["served"] == summary["quantity"]
        else "ready"
        if summary["ready"] + summary["served"] == summary["quantity"]
        else "preparing"
        if summary["preparing"] + summary["ready"] + summary["served"]
        else "new"
    )
    order.updated_at = utcnow()
    history.record(db, order, old, actor, (label + ". " + data.reason.strip())[:500])
    if data.action == "serve":
        attended(db, rid, order.table_id)
    db.flush()
    return order_view(db, order)


def events(db, rid, oid):
    require(
        db.scalar(select(Order.id).where(Order.id == oid, Order.restaurant_id == rid)) is not None,
        "Pedido no encontrado",
        404,
    )
    return [
        {
            **serialize(row, exclude=("restaurant_id", "order_id", "before_json", "after_json")),
            "before": json.loads(row.before_json),
            "after": json.loads(row.after_json),
        }
        for row in db.scalars(
            select(KitchenActionEvent)
            .where(KitchenActionEvent.restaurant_id == rid, KitchenActionEvent.order_id == oid)
            .order_by(KitchenActionEvent.occurred_at, KitchenActionEvent.id)
        )
    ]
