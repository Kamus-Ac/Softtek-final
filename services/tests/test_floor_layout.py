from copy import deepcopy
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect


def payload(table_id="t1"):
    return {
        "schemaVersion": 1,
        "units": "m",
        "expectedRevision": 0,
        "areas": [
            {
                "id": "main",
                "name": "Salón principal",
                "width": 12,
                "depth": 10,
                "tables": [
                    {
                        "tableId": table_id,
                        "x": 3,
                        "z": 3,
                        "width": 1.4,
                        "depth": 0.8,
                        "rotation": 45,
                        "shape": "rectangle",
                    }
                ],
            }
        ],
    }


def test_layout_persists_without_changing_operation_and_rejects_lost_update(client, headers):
    auth = headers()
    path = "/api/restaurants/demo/floor-layout"
    before = client.get("/api/restaurants/demo/tables", headers=auth).json()
    assert client.get(path, headers=auth).json()["revision"] == 0
    saved = client.put(path, headers=auth, json=payload())
    assert saved.status_code == 200, saved.text
    assert saved.json()["revision"] == 1
    assert saved.json()["updatedAt"]
    assert client.get(path, headers=auth).json() == saved.json()
    assert client.get("/api/restaurants/demo/tables", headers=auth).json() == before
    stale = client.put(path, headers=auth, json=payload())
    assert stale.status_code == 409
    changed = deepcopy(payload())
    changed["expectedRevision"] = 1
    changed["areas"][0]["name"] = "Terraza"
    assert client.put(path, headers=auth, json=changed).json()["revision"] == 2
    assert client.get(path, headers=auth).json()["areas"][0]["name"] == "Terraza"


def test_layout_permissions_membership_and_geometry(client, headers):
    path = "/api/restaurants/demo/floor-layout"
    assert client.put(path, headers=headers("mesero@demo.local"), json=payload()).status_code == 403
    assert client.get(path, headers=headers("cocina@demo.local")).status_code == 200
    assert client.get("/api/restaurants/unknown/floor-layout", headers=headers()).status_code == 403
    invalid = payload("missing")
    assert client.put(path, headers=headers(), json=invalid).status_code == 422
    invalid = payload()
    invalid["areas"][0]["tables"][0]["x"] = 0
    assert client.put(path, headers=headers(), json=invalid).status_code == 422
    assert client.get(path, headers=headers()).json()["revision"] == 0
    schema = client.get("/openapi.json").json()
    assert "LayoutInput" in schema["components"]["schemas"]


def test_floor_migration_upgrade_downgrade_isolated(tmp_path, monkeypatch):
    directory = Path(__file__).resolve().parents[1]
    database_url = "sqlite:///" + (tmp_path / "migration.sqlite").as_posix()
    monkeypatch.setenv("DATABASE_URL", database_url)
    config = Config(str(directory / "alembic.ini"))
    config.set_main_option("script_location", str(directory / "migrations"))
    command.upgrade(config, "head")
    engine = create_engine(database_url)
    assert "floor_layouts" in inspect(engine).get_table_names()
    command.downgrade(config, "0002")
    assert "floor_layouts" not in inspect(engine).get_table_names()
    assert "restaurant_tables" in inspect(engine).get_table_names()
    command.upgrade(config, "head")
    assert "floor_layouts" in inspect(engine).get_table_names()
    engine.dispose()
