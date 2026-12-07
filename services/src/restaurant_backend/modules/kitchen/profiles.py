import json

from sqlalchemy import select

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import utcnow
from restaurant_backend.modules.ordering.service import product
from restaurant_backend.services import catalog

from .models import KitchenProfile
from .schemas import ProfileDocument


def documents(db, rid):
    return {
        row.product_id: {"profileRevision": row.revision, **json.loads(row.document_json)}
        for row in db.scalars(select(KitchenProfile).where(KitchenProfile.restaurant_id == rid))
    }


def view(db, rid, pid):
    product(db, rid, pid)
    row = db.get(KitchenProfile, pid)
    require(row is None or row.restaurant_id == rid, "Producto no encontrado", 404)
    return {
        "revision": row.revision if row else 0,
        **(json.loads(row.document_json) if row else ProfileDocument().model_dump(by_alias=True)),
    }


def save(db, rid, pid, data, actor):
    catalog.restaurant(db, rid, lock=True)
    product(db, rid, pid)
    row = db.get(KitchenProfile, pid)
    require(row is None or row.restaurant_id == rid, "Producto no encontrado", 404)
    require(
        data.expected_revision == (row.revision if row else 0),
        "La ficha de Cocina cambió. Consulta antes de guardar.",
        409,
    )
    if row is None:
        row = KitchenProfile(product_id=pid, restaurant_id=rid, revision=0)
        db.add(row)
    row.revision += 1
    row.document_json = ProfileDocument(**data.model_dump()).model_dump_json(by_alias=True)
    row.updated_by, row.updated_at = actor.id, utcnow()
    db.flush()
    return view(db, rid, pid)
