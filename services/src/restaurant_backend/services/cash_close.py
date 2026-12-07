"""Corte de caja diario (demo): ventas cerradas, cobros por método, devoluciones y desglose."""

from collections import defaultdict
from datetime import date as Date
from datetime import datetime, time, timedelta

from sqlalchemy import select

from restaurant_backend.core.security import aware, utcnow
from restaurant_backend.database.models import Order, OrderItem, Table, TableVisit
from restaurant_backend.modules.ordering.models import OrderEvent, OrderState
from restaurant_backend.modules.ordering.payments_models import AccountPayment
from restaurant_backend.services import catalog
from restaurant_backend.services.reservations import BUSINESS_ZONE

METHODS = ("cash", "card", "transfer")


def business_window(day):
    start = datetime.combine(day, time.min, tzinfo=BUSINESS_ZONE)
    return start, start + timedelta(days=1)


def inside(value, start, end):
    return value is not None and start <= aware(value) < end


def ranked(groups, key="totalCents"):
    return sorted(groups.values(), key=lambda row: (-row[key], row["name"]))


def cash_close(db, rid, day: Date | None = None):
    catalog.restaurant(db, rid)
    day = day or utcnow().astimezone(BUSINESS_ZONE).date()
    start, end = business_window(day)

    paid = [
        order
        for order in db.scalars(select(Order).where(Order.restaurant_id == rid, Order.status == "paid"))
        if inside(order.updated_at, start, end)
    ]
    paid_ids = {order.id for order in paid}
    cancelled = sum(
        1
        for order in db.scalars(select(Order).where(Order.restaurant_id == rid, Order.status == "cancelled"))
        if inside(order.updated_at, start, end)
    )

    visit_of = {
        row.order_id: row.visit_id
        for row in db.scalars(select(OrderState).where(OrderState.restaurant_id == rid))
        if row.order_id in paid_ids
    }
    all_payments = db.scalars(select(AccountPayment).where(AccountPayment.restaurant_id == rid)).all()
    visits_with_ledger = {row.visit_id for row in all_payments}
    payments = [row for row in all_payments if inside(row.created_at, start, end)]

    methods = {method: 0 for method in METHODS}
    for row in payments:
        if row.amount_cents > 0:
            methods[row.method] = methods.get(row.method, 0) + row.amount_cents
    quick_cash = sum(order.total_cents for order in paid if visit_of.get(order.id) not in visits_with_ledger)
    refunds = -sum(row.amount_cents for row in payments if row.amount_cents < 0)
    gross = sum(order.total_cents for order in paid)

    closers = {}
    for event in db.scalars(
        select(OrderEvent)
        .where(OrderEvent.restaurant_id == rid, OrderEvent.to_status == "paid")
        .order_by(OrderEvent.occurred_at)
    ):
        if event.order_id in paid_ids:
            closers[event.order_id] = event.actor_name or "Sin registro"
    staff = defaultdict(lambda: {"name": "", "orders": 0, "totalCents": 0})
    for order in paid:
        name = closers.get(order.id, "Sin registro")
        row = staff[name]
        row["name"], row["orders"], row["totalCents"] = (
            name,
            row["orders"] + 1,
            row["totalCents"] + order.total_cents,
        )

    products = defaultdict(lambda: {"name": "", "quantity": 0, "totalCents": 0})
    if paid_ids:
        for line in db.scalars(select(OrderItem).where(OrderItem.order_id.in_(paid_ids))):
            row = products[line.name]
            row["name"] = line.name
            row["quantity"] += line.quantity
            row["totalCents"] += line.price_cents * line.quantity

    hours = defaultdict(int)
    for order in paid:
        hours[aware(order.updated_at).astimezone(BUSINESS_ZONE).hour] += order.total_cents

    closed_visits = [
        visit
        for visit in db.scalars(select(TableVisit).where(TableVisit.restaurant_id == rid))
        if inside(visit.closed_at, start, end)
    ]
    open_tables = db.scalars(
        select(Table).where(Table.restaurant_id == rid, Table.active.is_(True), Table.status != "free")
    ).all()
    pending = sum(
        order.total_cents
        for order in db.scalars(
            select(Order).where(Order.restaurant_id == rid, Order.status.not_in(["paid", "cancelled"]))
        )
    )

    collected = sum(methods.values()) + quick_cash - refunds
    return {
        "date": day.isoformat(),
        "timezone": str(BUSINESS_ZONE),
        "paymentMode": "demo",
        "generatedAt": utcnow().isoformat(),
        "grossSalesCents": gross,
        "refundsCents": refunds,
        "netSalesCents": gross - refunds,
        "collectedCents": collected,
        "paidOrders": len(paid),
        "cancelledOrders": cancelled,
        "closedVisits": len(closed_visits),
        "averageTicketCents": round(gross / len(closed_visits)) if closed_visits else None,
        "byMethod": [
            {"method": "cash", "label": "Efectivo", "totalCents": methods["cash"] + quick_cash},
            {"method": "card", "label": "Tarjeta", "totalCents": methods["card"]},
            {"method": "transfer", "label": "Transferencia", "totalCents": methods["transfer"]},
        ],
        "quickCheckoutCents": quick_cash,
        "byProduct": ranked(products),
        "byStaff": ranked(staff),
        "byHour": [{"hour": hour, "totalCents": hours[hour]} for hour in sorted(hours)],
        "openTables": len(open_tables),
        "pendingCents": pending,
    }
