"""Reporte diario de servicio y visión: atención por mesa y alertas de mesas desatendidas."""

from collections import defaultdict
from datetime import date as Date

from sqlalchemy import select

from restaurant_backend.core.security import aware, utcnow
from restaurant_backend.database.models import Table, TableVisit, VisionEvent
from restaurant_backend.services import catalog
from restaurant_backend.services.cash_close import business_window, inside
from restaurant_backend.services.reservations import BUSINESS_ZONE


def seconds_between(start, end):
    return max(0.0, (aware(end) - aware(start)).total_seconds())


def average(values):
    return round(sum(values) / len(values)) if values else None


def service_report(db, rid, day: Date | None = None):
    restaurant = catalog.restaurant(db, rid)
    threshold = restaurant.threshold_seconds
    day = day or utcnow().astimezone(BUSINESS_ZONE).date()
    start, end = business_window(day)
    labels = {row.id: row.label for row in db.scalars(select(Table).where(Table.restaurant_id == rid))}

    per_table = defaultdict(
        lambda: {"visits": 0, "firstService": [], "late": 0, "alerts": 0, "responses": [], "pending": 0}
    )
    visits = [
        row
        for row in db.scalars(select(TableVisit).where(TableVisit.restaurant_id == rid))
        if inside(row.opened_at, start, end)
    ]
    first_service = []
    late = 0
    for visit in visits:
        row = per_table[visit.table_id]
        row["visits"] += 1
        if visit.first_service_at is not None:
            wait = seconds_between(visit.opened_at, visit.first_service_at)
            row["firstService"].append(wait)
            first_service.append(wait)
            if wait > threshold:
                row["late"] += 1
                late += 1

    alerts = [
        event
        for event in db.scalars(
            select(VisionEvent)
            .where(VisionEvent.restaurant_id == rid, VisionEvent.event_type == "table_unattended")
            .order_by(VisionEvent.occurred_at)
        )
        if inside(event.occurred_at, start, end)
    ]
    responses = []
    hours = defaultdict(int)
    for event in alerts:
        hours[aware(event.occurred_at).astimezone(BUSINESS_ZONE).hour] += 1
        if event.table_id is None:
            continue
        row = per_table[event.table_id]
        row["alerts"] += 1
        if event.acknowledged_at is None:
            row["pending"] += 1
        else:
            wait = seconds_between(event.occurred_at, event.acknowledged_at)
            row["responses"].append(wait)
            responses.append(wait)

    tables = [
        {
            "tableId": tid,
            "label": labels.get(tid, tid),
            "visits": row["visits"],
            "averageFirstServiceSeconds": average(row["firstService"]),
            "maxFirstServiceSeconds": round(max(row["firstService"])) if row["firstService"] else None,
            "lateVisits": row["late"],
            "alerts": row["alerts"],
            "pendingAlerts": row["pending"],
            "averageResponseSeconds": average(row["responses"]),
        }
        for tid, row in per_table.items()
    ]
    tables.sort(key=lambda row: (-row["alerts"], -(row["averageFirstServiceSeconds"] or 0), row["label"]))

    return {
        "date": day.isoformat(),
        "timezone": str(BUSINESS_ZONE),
        "thresholdSeconds": threshold,
        "visits": len(visits),
        "servedVisits": len(first_service),
        "averageFirstServiceSeconds": average(first_service),
        "lateVisits": late,
        "alerts": len(alerts),
        "acknowledgedAlerts": len(responses),
        "pendingAlerts": sum(1 for event in alerts if event.acknowledged_at is None),
        "averageResponseSeconds": average(responses),
        "tables": tables,
        "alertsByHour": [{"hour": hour, "alerts": hours[hour]} for hour in sorted(hours)],
        "recentAlerts": [
            {
                "id": event.id,
                "tableId": event.table_id,
                "label": labels.get(event.table_id, "Sin mesa") if event.table_id else "Sin mesa",
                "source": event.source,
                "occurredAt": aware(event.occurred_at).isoformat(),
                "acknowledgedAt": aware(event.acknowledged_at).isoformat() if event.acknowledged_at else None,
                "responseSeconds": round(seconds_between(event.occurred_at, event.acknowledged_at))
                if event.acknowledged_at
                else None,
            }
            for event in reversed(alerts[-20:])
        ],
    }
