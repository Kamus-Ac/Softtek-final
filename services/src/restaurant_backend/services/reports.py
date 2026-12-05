from sqlalchemy import select

from restaurant_backend.core.security import aware
from restaurant_backend.database.models import Order, Reservation, TableVisit, VisionEvent
from restaurant_backend.modules.ordering.payments import refunded_after_checkout
from restaurant_backend.services import catalog


def report(db, rid):
    tables = catalog.tables(db, rid)
    orders = db.scalars(select(Order).where(Order.restaurant_id == rid)).all()
    visits = db.scalars(
        select(TableVisit).where(TableVisit.restaurant_id == rid, TableVisit.first_service_at.is_not(None))
    ).all()
    times = [max(0, (aware(v.first_service_at) - aware(v.opened_at)).total_seconds()) for v in visits]
    return {
        "tables": len(tables),
        "occupied": sum(t.status != "free" for t in tables),
        "activeOrders": sum(o.status not in {"paid", "cancelled"} for o in orders),
        "paidOrders": sum(o.status == "paid" for o in orders),
        "revenueCents": sum(o.total_cents for o in orders if o.status == "paid")
        - refunded_after_checkout(db, rid),
        "averageFirstServiceSeconds": round(sum(times) / len(times)) if times else None,
        "reservations": len(db.scalars(select(Reservation.id).where(Reservation.restaurant_id == rid)).all()),
        "alerts": len(
            db.scalars(
                select(VisionEvent.id).where(
                    VisionEvent.restaurant_id == rid,
                    VisionEvent.acknowledged_at.is_(None),
                    VisionEvent.event_type == "table_unattended",
                )
            ).all()
        ),
    }
