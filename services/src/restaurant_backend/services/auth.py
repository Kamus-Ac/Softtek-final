from datetime import timedelta

from sqlalchemy import select

from restaurant_backend.core.errors import DomainError, require
from restaurant_backend.core.security import aware, digest, password_hash, password_matches, token, utcnow
from restaurant_backend.database.models import AuthSession, User
from restaurant_backend.services.serialization import user_view

MANAGE = {"platform_admin", "owner", "gerente"}
SERVICE = MANAGE | {"mesero"}
KITCHEN = MANAGE | {"cocina"}
STAFF = SERVICE | KITCHEN


def authenticate(db, bearer):
    raw = bearer.removeprefix("Bearer ") if bearer.startswith("Bearer ") else ""
    entry = db.get(AuthSession, digest(raw)) if raw else None
    if not entry or aware(entry.expires_at) <= utcnow():
        return None
    user = db.get(User, entry.user_id)
    return user if user and user.active else None


def require_role(user, roles):
    require(user is not None and user.role in roles, "No tienes permisos para esta acción", 403)


def can_access_restaurant(user, restaurant_id):
    return user is not None and (
        user.role == "platform_admin" or (user.role in STAFF and user.restaurant_id == restaurant_id)
    )


def authorize(user, restaurant_id, roles=None):
    require(can_access_restaurant(user, restaurant_id), "Restaurante fuera de tu sesión", 403)
    if roles:
        require_role(user, roles)


def login(db, data, hours):
    user = db.scalar(select(User).where(User.email == data.email.lower(), User.active.is_(True)))
    require(
        user is not None and password_matches(data.password, user.password_hash),
        "Credenciales inválidas",
        401,
    )
    access = token()
    db.add(
        AuthSession(token_hash=digest(access), user_id=user.id, expires_at=utcnow() + timedelta(hours=hours))
    )
    return {"accessToken": access, "user": user_view(user)}


def register(db, data, restaurant_id=None, role="customer"):
    if db.scalar(select(User.id).where(User.email == data.email.lower())):
        raise DomainError("Ese correo ya existe", 409)
    user = User(
        name=data.name,
        email=data.email.lower(),
        password_hash=password_hash(data.password),
        restaurant_id=restaurant_id,
        role=role,
    )
    db.add(user)
    db.flush()
    return user
