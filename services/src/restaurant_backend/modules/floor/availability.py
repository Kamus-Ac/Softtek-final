"""Narrow integration port used by legacy orders and reservations."""

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.modules.floor.models import TableControl


def unavailable_ids(db, rid):
    return set(
        db.scalars(
            select(TableControl.table_id).where(
                TableControl.restaurant_id == rid, TableControl.availability != "ready"
            )
        )
    )


def require_ready(db, rid, tid):
    row = db.get(TableControl, tid)
    require(row is None or row.restaurant_id == rid, "Mesa no encontrada", 404)
    require(row is None or row.availability == "ready", "La mesa está en limpieza o bloqueada", 409)
