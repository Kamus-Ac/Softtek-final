"""Demo ledger; this module never contacts a payment provider."""

import hashlib
import json

from sqlalchemy import func, select

from restaurant_backend.core.errors import require
from restaurant_backend.database.models import Order, TableVisit
from restaurant_backend.modules.ordering import accounts
from restaurant_backend.modules.ordering.payments_models import AccountPayment, PaymentRequest
from restaurant_backend.services import catalog
from restaurant_backend.services.serialization import serialize


def entries(db, rid, vid):
    return db.scalars(
        select(AccountPayment)
        .where(
            AccountPayment.restaurant_id == rid,
            AccountPayment.visit_id == vid,
        )
        .order_by(AccountPayment.created_at, AccountPayment.id)
    ).all()


def guard_changes(db, rid, vid):
    if not vid:
        return
    net = db.scalar(
        select(func.coalesce(func.sum(AccountPayment.amount_cents), 0)).where(
            AccountPayment.restaurant_id == rid,
            AccountPayment.visit_id == vid,
        )
    )
    require(
        net == 0,
        "Hay abonos registrados. Gerencia debe devolverlos antes de reorganizar, trasladar o cancelar.",
        409,
    )


def balances(db, rid, vid, groups, closed):
    rows = entries(db, rid, vid)
    for group in groups:
        paid = sum(row.amount_cents for row in rows if row.account_id == group["id"])
        group["paidCents"] = paid if rows else (group["totalCents"] if closed else 0)
        group["balanceCents"] = 0 if closed else group["totalCents"] - paid
    return {
        "paymentMode": "demo",
        "legacySettlement": closed and not rows,
        "paidCents": sum(row.amount_cents for row in rows)
        if rows
        else (sum(group["totalCents"] for group in groups) if closed else 0),
        "balanceCents": sum(group["balanceCents"] for group in groups),
        "payments": [
            {
                **serialize(row, exclude=("restaurant_id",)),
                "refundableCents": row.amount_cents
                + sum(other.amount_cents for other in rows if other.refunded_payment_id == row.id)
                if row.amount_cents > 0
                else 0,
            }
            for row in rows
        ],
    }


def fingerprint(action, target, data):
    payload = {
        "action": action,
        "target": target,
        "data": data.model_dump(mode="json", by_alias=True, exclude={"client_request_id"}),
    }
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    ).hexdigest()


def replay(db, rid, actor, request_id, digest):
    row = db.get(PaymentRequest, (rid, str(request_id)))
    if row is None:
        return None
    require(
        row.actor_id == actor.id and row.payload_hash == digest,
        "Identificador de pago ya usado por otro contenido o usuario",
        409,
    )
    return {**json.loads(row.result_json), "replayed": True}


def receipt(db, rid, actor, request_id):
    row = db.get(PaymentRequest, (rid, str(request_id)))
    require(row is not None and row.actor_id == actor.id, "Envío no encontrado", 404)
    return json.loads(row.result_json)


def remember(db, rid, actor, data, digest, ids):
    result = {
        "requestId": str(data.client_request_id),
        "entryIds": ids,
        "paymentMode": "demo",
        "replayed": False,
    }
    db.add(
        PaymentRequest(
            restaurant_id=rid,
            actor_id=actor.id,
            request_id=str(data.client_request_id),
            payload_hash=digest,
            result_json=json.dumps(result),
        )
    )
    db.flush()
    return result


def pay(db, rid, vid, aid, data, actor):
    catalog.restaurant(db, rid, lock=True)
    digest = fingerprint("pay", vid + "/" + aid, data)
    existing = replay(db, rid, actor, data.client_request_id, digest)
    if existing is not None:
        return existing
    accounts.visit(db, rid, vid, active=True)
    current = accounts.view(db, rid, vid)
    require(current["complete"], "La cuenta no tiene un desglose completo", 409)
    require(
        current["revision"] == data.expected_revision
        and current["ordersToken"] == data.expected_orders_token,
        "La cuenta o los pedidos cambiaron. Consulta de nuevo antes del abono.",
        409,
    )
    group = next((group for group in current["accounts"] if group["id"] == aid), None)
    require(group is not None, "Cuenta no encontrada", 404)
    amount = sum(part.amount_cents for part in data.parts)
    require(amount <= group["balanceCents"], "El abono supera el saldo pendiente de esta cuenta", 409)
    ids = []
    for part in data.parts:
        row = AccountPayment(
            restaurant_id=rid,
            visit_id=vid,
            account_id=aid,
            account_label=group["label"],
            amount_cents=part.amount_cents,
            method=part.method,
            actor_id=actor.id,
            actor_name=actor.name,
            reason=data.reason.strip(),
        )
        db.add(row)
        db.flush()
        ids.append(row.id)
    accounts.record(
        db,
        rid,
        vid,
        actor,
        "payment-recorded",
        data.reason.strip(),
        {"entryIds": ids, "amountCents": amount, "accountId": aid},
    )
    return remember(db, rid, actor, data, digest, ids)


def refund(db, rid, vid, pid, data, actor):
    catalog.restaurant(db, rid, lock=True)
    digest = fingerprint("refund", vid + "/" + pid, data)
    existing = replay(db, rid, actor, data.client_request_id, digest)
    if existing is not None:
        return existing
    accounts.visit(db, rid, vid)
    original = db.scalar(
        select(AccountPayment).where(
            AccountPayment.restaurant_id == rid,
            AccountPayment.visit_id == vid,
            AccountPayment.id == pid,
            AccountPayment.amount_cents > 0,
        )
    )
    require(original is not None, "Abono no encontrado", 404)
    returned = db.scalar(
        select(func.coalesce(func.sum(AccountPayment.amount_cents), 0)).where(
            AccountPayment.restaurant_id == rid, AccountPayment.refunded_payment_id == pid
        )
    )
    require(
        data.amount_cents <= original.amount_cents + returned,
        "La devolución supera el importe disponible del abono",
        409,
    )
    row = AccountPayment(
        restaurant_id=rid,
        visit_id=vid,
        account_id=original.account_id,
        account_label=original.account_label,
        amount_cents=-data.amount_cents,
        method=original.method,
        refunded_payment_id=pid,
        actor_id=actor.id,
        actor_name=actor.name,
        reason=data.reason.strip(),
    )
    db.add(row)
    db.flush()
    accounts.record(
        db,
        rid,
        vid,
        actor,
        "payment-refunded",
        data.reason.strip(),
        {"entryId": row.id, "originalEntryId": pid, "amountCents": data.amount_cents},
    )
    return remember(db, rid, actor, data, digest, [row.id])


def checkout_mode(db, rid, tid):
    current = db.scalar(
        select(TableVisit).where(
            TableVisit.restaurant_id == rid, TableVisit.table_id == tid, TableVisit.closed_at.is_(None)
        )
    )
    if current is None:
        return "demo-cash"
    rows = entries(db, rid, current.id)
    if not rows:
        return "demo-cash"
    snapshot = accounts.view(db, rid, current.id)
    unpaid = set(
        db.scalars(
            select(Order.id).where(
                Order.restaurant_id == rid, Order.table_id == tid, Order.status.not_in(["paid", "cancelled"])
            )
        )
    )
    require(
        unpaid == {order["id"] for order in snapshot["orders"]},
        "Hay pedidos sin visita compatible. Revisa la cuenta antes de liberar la mesa.",
        409,
    )
    require(
        snapshot["balanceCents"] == 0 and all(group["balanceCents"] == 0 for group in snapshot["accounts"]),
        "Hay saldo pendiente. Registra los abonos desde Cuentas antes de liberar la mesa.",
        409,
    )
    methods = {row.method for row in rows if row.amount_cents > 0}
    return "demo-mixed" if len(methods) > 1 else "demo-" + next(iter(methods))


def refunded_after_checkout(db, rid):
    return -db.scalar(
        select(func.coalesce(func.sum(AccountPayment.amount_cents), 0))
        .join(
            TableVisit,
            TableVisit.id == AccountPayment.visit_id,
        )
        .where(
            AccountPayment.restaurant_id == rid,
            TableVisit.restaurant_id == rid,
            TableVisit.closed_at.is_not(None),
            AccountPayment.created_at >= TableVisit.closed_at,
            AccountPayment.amount_cents < 0,
        )
    )
