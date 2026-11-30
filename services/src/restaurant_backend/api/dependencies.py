from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from restaurant_backend.core.errors import require
from restaurant_backend.database.models import User
from restaurant_backend.services.auth import authenticate


def get_db(request: Request):
    with request.app.state.database.sessions() as db:
        if request.method not in {"GET", "HEAD", "OPTIONS"} and db.bind.dialect.name == "sqlite":
            db.execute(text("BEGIN IMMEDIATE"))
        try:
            yield db
        except Exception:
            db.rollback()
            raise


DB = Annotated[Session, Depends(get_db)]


def current_user(request: Request, db: DB):
    user = authenticate(db, request.headers.get("authorization", ""))
    require(user is not None, "Se requiere iniciar sesión", 401)
    return user


CurrentUser = Annotated[User, Depends(current_user)]


async def commit(request: Request, db: Session, rid: str, entity: str):
    db.commit()
    await request.app.state.hub.broadcast(rid, entity)
