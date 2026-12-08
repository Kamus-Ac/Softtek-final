import sqlite3

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from restaurant_backend.core.errors import DomainError, require
from restaurant_backend.database.models import ACTIVE_OWNER_INDEX, User
from restaurant_backend.services import auth, catalog

OPERATIVE_ROLES = {"mesero", "cocina"}
OWNER_MANAGED_ROLES = OPERATIVE_ROLES | {"gerente"}
MANAGED_ROLES = {
    "platform_admin": OWNER_MANAGED_ROLES | {"owner"},
    "owner": OWNER_MANAGED_ROLES,
    "gerente": OPERATIVE_ROLES,
}


def require_authority(actor, role):
    require(role in MANAGED_ROLES[actor.role], "No puedes administrar cuentas con ese rol", 403)


def register(db, rid, data, actor):
    auth.authorize(actor, rid, auth.MANAGE)
    require_authority(actor, data.role)
    catalog.restaurant(db, rid)
    try:
        return auth.register(db, data, rid, data.role)
    except IntegrityError as error:
        cause = error.orig
        constraint = getattr(getattr(cause, "diag", None), "constraint_name", None)
        if constraint == ACTIVE_OWNER_INDEX or (
            isinstance(cause, sqlite3.IntegrityError)
            and str(cause) == "UNIQUE constraint failed: users.restaurant_id"
        ):
            raise DomainError("Este restaurante ya tiene un propietario activo", 409, "conflict") from error
        raise


def deactivate(db, rid, uid, actor):
    auth.authorize(actor, rid, auth.MANAGE)
    require(uid != actor.id, "No puedes desactivar tu propia cuenta", 403)
    # PostgreSQL serializes team removals per restaurant. SQLite starts writes with BEGIN IMMEDIATE.
    catalog.restaurant(db, rid, lock=True)
    row = db.scalar(select(User).where(User.id == uid, User.restaurant_id == rid))
    require(row is not None, "Usuario no encontrado", 404)
    require_authority(actor, row.role)
    require(row.role != "owner" or not row.active, "No puedes desactivar al propietario activo", 403)
    if row.role == "gerente" and row.active:
        other_admin = db.scalar(
            select(User.id)
            .where(
                User.restaurant_id == rid,
                User.id != uid,
                User.role.in_(("gerente", "owner")),
                User.active.is_(True),
            )
            .limit(1)
        )
        require(
            other_admin is not None, "No puedes desactivar al último gerente sin un propietario activo", 409
        )
    row.active = False
