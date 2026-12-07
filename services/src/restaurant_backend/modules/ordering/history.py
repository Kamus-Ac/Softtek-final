"""Revisions, append-only status history and retry receipts for ordering."""

import hashlib
import json

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.database.models import Order
from restaurant_backend.modules.ordering.models import OrderEvent, OrderRequest, OrderState
from restaurant_backend.services.serialization import serialize


def payload_hash(data):
    document = data.model_dump(mode="json", by_alias=True, exclude={"client_request_id"})
    for line in document["items"]:
        line["choices"] = sorted(line["choices"])
    return hashlib.sha256(
        json.dumps(document, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    ).hexdigest()


def replay(db, rid, data, actor):
    if data.client_request_id is None:
        return None
    receipt = db.get(OrderRequest, (rid, str(data.client_request_id)))
    if receipt is None:
        return None
    require(
        receipt.actor_id == (actor.id if actor else None),
        "Este envío pertenece a otra sesión de trabajo",
        409,
    )
    require(
        receipt.payload_hash == payload_hash(data),
        "Este envío ya fue registrado con otro contenido. Revisa Pedidos antes de crear otro.",
        409,
    )
    row = db.scalar(select(Order).where(Order.id == receipt.order_id, Order.restaurant_id == rid))
    require(row is not None, "No se pudo recuperar el pedido registrado", 409)
    return row


def record(db, order, old_status, actor=None, reason="", visit_id=None):
    state = db.get(OrderState, order.id)
    if state is None:
        state = OrderState(
            order_id=order.id, restaurant_id=order.restaurant_id, revision=0, visit_id=visit_id
        )
        db.add(state)
    require(state.restaurant_id == order.restaurant_id, "Pedido no encontrado", 404)
    state.revision += 1
    db.add(
        OrderEvent(
            order_id=order.id,
            restaurant_id=order.restaurant_id,
            revision=state.revision,
            from_status=old_status,
            to_status=order.status,
            actor_id=actor.id if actor else None,
            actor_name=actor.name if actor else "Proceso interno sin usuario",
            source="staff" if actor else "internal",
            reason=reason,
        )
    )
    db.flush()
    return state


def save_receipt(db, rid, data, order_id, actor):
    if data.client_request_id is not None:
        db.add(
            OrderRequest(
                restaurant_id=rid,
                request_id=str(data.client_request_id),
                order_id=order_id,
                actor_id=actor.id if actor else None,
                payload_hash=payload_hash(data),
            )
        )
        db.flush()


def check_revision(db, order, expected):
    state = db.get(OrderState, order.id)
    revision = state.revision if state else 0
    require(
        expected is None or expected == revision,
        "El pedido cambió en otra sesión. Actualiza antes de continuar.",
        409,
    )
    return revision


def events(db, rid, oid):
    order = db.scalar(select(Order).where(Order.id == oid, Order.restaurant_id == rid))
    require(order is not None, "Pedido no encontrado", 404)
    rows = db.scalars(
        select(OrderEvent)
        .where(OrderEvent.restaurant_id == rid, OrderEvent.order_id == oid)
        .order_by(OrderEvent.revision)
    )
    return {
        "revision": check_revision(db, order, None),
        "events": [serialize(row, exclude=("restaurant_id", "order_id")) for row in rows],
        "hasLegacyGap": not bool(
            db.scalar(
                select(OrderEvent).where(
                    OrderEvent.restaurant_id == rid,
                    OrderEvent.order_id == oid,
                    OrderEvent.from_status.is_(None),
                )
            )
        ),
    }
