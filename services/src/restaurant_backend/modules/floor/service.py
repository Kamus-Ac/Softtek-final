import json

from restaurant_backend.core.errors import require
from restaurant_backend.core.security import aware, utcnow
from restaurant_backend.modules.floor.models import FloorLayout
from restaurant_backend.services import catalog


def layout(db, rid):
    catalog.restaurant(db, rid)
    row = db.get(FloorLayout, rid)
    if not row:
        return {"schemaVersion": 1, "units": "m", "revision": 0, "areas": [], "updatedAt": None}
    return {
        **json.loads(row.document_json),
        "revision": row.revision,
        "updatedAt": aware(row.updated_at).isoformat(),
    }


def save_layout(db, rid, data, user):
    catalog.restaurant(db, rid, lock=True)
    row = db.get(FloorLayout, rid)
    revision = row.revision if row else 0
    require(
        revision == data.expected_revision,
        "El plano cambió en otra sesión. Recarga antes de guardar; tu borrador no se sobrescribió.",
        409,
    )
    available = {table.id for table in catalog.tables(db, rid)}
    placed = {table.table_id for area in data.areas for table in area.tables}
    require(placed <= available, "El plano contiene mesas inexistentes, inactivas o de otro restaurante", 422)
    document = json.dumps(data.model_dump(by_alias=True, exclude={"expected_revision"}))
    if not row:
        row = FloorLayout(restaurant_id=rid, revision=1, document_json=document, updated_by=user.id)
        db.add(row)
    else:
        row.revision += 1
        row.document_json = document
        row.updated_at = utcnow()
        row.updated_by = user.id
    db.flush()
    return layout(db, rid)
