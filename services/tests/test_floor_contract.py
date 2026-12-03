import pytest
from pydantic import ValidationError

from restaurant_backend.modules.floor.schemas import ControlInput, GuestInput, LayoutInput


def layout():
    return {
        "schemaVersion": 1,
        "expectedRevision": 0,
        "units": "m",
        "areas": [
            {
                "id": "salon",
                "name": "Salón",
                "width": 10,
                "depth": 8,
                "tables": [
                    {
                        "tableId": "t1",
                        "x": 2,
                        "z": 2,
                        "width": 1.2,
                        "depth": 1.2,
                        "rotation": 0,
                        "shape": "round",
                    }
                ],
            }
        ],
    }


def test_floor_contract_round_trip_and_unknown_guests():
    data = layout()
    assert LayoutInput.model_validate(data).model_dump(by_alias=True) == data
    assert GuestInput(guestCount=None).guest_count is None
    assert GuestInput(guestCount=0).guest_count == 0
    assert ControlInput(expectedRevision=0).model_fields_set == {"expected_revision"}


@pytest.mark.parametrize("change", ["version", "rotation", "round", "outside", "duplicate", "nan"])
def test_floor_rejects_invalid_geometry(change):
    data = layout()
    table = data["areas"][0]["tables"][0]
    if change == "version":
        data["schemaVersion"] = 2
    elif change == "rotation":
        table["rotation"] = 360
    elif change == "round":
        table["depth"] = 2
    elif change == "outside":
        table["x"] = 0
    elif change == "duplicate":
        data["areas"][0]["tables"].append(dict(table))
    else:
        table["x"] = float("nan")
    with pytest.raises(ValidationError):
        LayoutInput.model_validate(data)
