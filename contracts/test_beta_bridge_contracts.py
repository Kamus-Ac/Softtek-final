"""Valida la extensión beta sin equipararla con el contrato final /api/v1."""
import copy
import json
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker
from openapi_spec_validator import validate

ROOT = Path(__file__).resolve().parents[1]
BETA = json.loads((ROOT / "docs/contracts/beta-openapi.yaml").read_text(encoding="utf-8"))
EVENT = json.loads((ROOT / "docs/contracts/vision-ingest.schema.json").read_text(encoding="utf-8"))


class BetaBridgeContractTests(unittest.TestCase):
    def test_openapi_and_event_schema_are_valid(self):
        validate(BETA)
        Draft202012Validator.check_schema(EVENT)

    def test_embedded_schema_matches_standalone(self):
        self.assertEqual(BETA["components"]["schemas"]["TrackedVisionEvent"],
                         {k: v for k, v in EVENT.items() if k != "$schema"})

    def test_event_examples_and_privacy_boundaries(self):
        validator = Draft202012Validator(EVENT, format_checker=FormatChecker())
        event = {"eventId": "10000000-0000-4000-8000-000000000001",
                 "analysisId": "10000000-0000-4000-8000-000000000002", "tableId": "t2",
                 "eventType": "table_unattended", "occurredAt": "2026-12-01T12:00:00Z",
                 "source": "sam2-annotated-video",
                 "payload": {"inference": True, "frameIndex": 450, "secondsSinceService": 90}}
        validator.validate(event)
        for mutation in ({"eventId": "invalid"}, {"image": "base64"}, {"source": "demo"},
                         {"eventType": "table_attended"}, {"occurredAt": "2026-12-01T12:00:00"}):
            self.assertFalse(validator.is_valid({**event, **mutation}))
        for payload in ({"inference": False}, {"frameIndex": -1}, {"secondsSinceService": -1},
                        {"video": "base64"}, {"reason": "table_empty"}):
            self.assertFalse(validator.is_valid({**event, "payload": {**event["payload"], **payload}}))
        closed = copy.deepcopy(event)
        closed["eventType"] = "table_attended"
        closed["payload"]["reason"] = "waiter_present"
        validator.validate(closed)
        occupied = {**event, "eventType": "table_occupied", "source": "sam2-live",
                    "payload": {"inference": True, "frameIndex": 3, "secondsSinceService": 10}}
        validator.validate(occupied)
        self.assertFalse(validator.is_valid({**occupied, "source": "sam2-annotated-video"}))
        validator.validate({**event, "source": "sam2-live"})

    def test_manager_and_device_credentials_are_distinct(self):
        base = "/api/restaurants/{restaurantId}/vision"
        for suffix, method in (("config", "get"), ("ingest", "post")):
            self.assertEqual(BETA["paths"][base + "/" + suffix][method]["security"], [{"visionDevice": []}])
        for method in ("get", "post"):
            operation = BETA["paths"][base + "/devices"][method]
            self.assertEqual(operation["security"], [{"session": []}])
            self.assertEqual(operation["x-roles"], ["platform_admin", "owner", "gerente"])


if __name__ == "__main__":
    unittest.main()
