import unittest
from uuid import uuid4

from ocupacion import (
    PersonObservation,
    RestaurantMonitor,
    TableZone,
    api_event,
    assign_people,
    iso_time,
    point_in_polygon,
    zones_from_config,
)

T0 = 1_765_000_000.0
SQUARE_A = [[0, 0], [100, 0], [100, 100], [0, 100]]
SQUARE_B = [[200, 0], [300, 0], [300, 100], [200, 100]]


def at(seconds):
    return iso_time(T0 + seconds)


def customer(x, y, oid=1):
    return PersonObservation(oid, "customer", centroid=(x, y))


def waiter(x, y, oid=9):
    return PersonObservation(oid, "waiter", centroid=(x, y))


class GeometryTests(unittest.TestCase):
    def test_point_in_polygon(self):
        self.assertTrue(point_in_polygon(50, 50, SQUARE_A))
        self.assertFalse(point_in_polygon(150, 50, SQUARE_A))

    def test_zones_from_config_scales_and_skips_unknown_tables(self):
        config = {
            "tables": [{"id": "t1", "label": "Mesa 1", "status": "free"}],
            "zones": [
                {"tableId": "t1", "points": [[0.1, 0.1], [0.5, 0.1], [0.5, 0.5]]},
                {"tableId": "zz", "points": [[0, 0], [1, 0], [1, 1]]},
            ],
        }
        zones = zones_from_config(config, 1000, 500)
        self.assertEqual(len(zones), 1)
        self.assertEqual(zones[0].label, "Mesa 1")
        self.assertEqual(zones[0].polygon[1], [500.0, 50.0])

    def test_each_person_counts_once_in_best_zone(self):
        zones = [TableZone("a", "A", SQUARE_A), TableZone("b", "B", SQUARE_B)]
        people = [
            PersonObservation(1, "customer", overlaps={"a": 0.2, "b": 0.6}),
            PersonObservation(2, "customer", overlaps={"a": 0.05}),
            customer(50, 50, oid=3),
            waiter(250, 50),
        ]
        counts = assign_people(people, zones)
        self.assertEqual(counts["a"], {"customers": 1, "waiters": 0})
        self.assertEqual(counts["b"], {"customers": 1, "waiters": 1})


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.monitor = RestaurantMonitor(
            [TableZone("a", "Mesa A", SQUARE_A), TableZone("b", "Mesa B", SQUARE_B)],
            threshold_sec=900,
            occupy_after_sec=10,
            free_after_sec=60,
        )

    def types(self, events):
        return [(e["tableId"], e["type"]) for e in events]

    def test_requires_zones(self):
        with self.assertRaises(ValueError):
            RestaurantMonitor([])

    def test_brief_presence_does_not_occupy(self):
        self.assertEqual(self.monitor.observe(at(0), [customer(50, 50)]), [])
        self.assertEqual(self.monitor.observe(at(5), []), [])
        self.assertEqual(self.monitor.observe(at(20), [customer(50, 50)]), [])
        snap = self.monitor.snapshot()
        self.assertEqual(snap["counts"], {"tables": 2, "occupied": 0, "free": 2, "unattended": 0})

    def test_people_already_seated_occupy_on_first_analysis(self):
        monitor = RestaurantMonitor(
            [TableZone("a", "Mesa A", SQUARE_A), TableZone("b", "Mesa B", SQUARE_B)],
            threshold_sec=60,
            occupy_after_sec=10,
            occupy_on_start=True,
        )
        events = monitor.observe(at(0), [customer(50, 50)])
        self.assertEqual(self.types(events), [("a", "table_occupied")])
        snap = monitor.snapshot()
        self.assertEqual(snap["counts"], {"tables": 2, "occupied": 1, "free": 1, "unattended": 0})
        self.assertEqual(snap["tables"][0]["occupiedSince"], at(0))
        # Alguien que llega después sí espera `occupy_after_sec`.
        self.assertEqual(monitor.observe(at(5), [customer(50, 50), customer(250, 50, oid=2)]), [])
        events = monitor.observe(at(15), [customer(50, 50), customer(250, 50, oid=2)])
        self.assertEqual(self.types(events), [("b", "table_occupied")])
        # El temporizador de la mesa A cuenta desde el primer análisis.
        events = monitor.observe(at(60), [customer(50, 50), customer(250, 50, oid=2)])
        self.assertEqual(self.types(events), [("a", "table_unattended")])

    def test_shows_attended_while_waiter_is_there_and_shortly_after(self):
        monitor = RestaurantMonitor(
            [TableZone("a", "Mesa A", SQUARE_A)],
            threshold_sec=60,
            occupy_after_sec=10,
            attended_show_sec=30,
        )
        monitor.observe(at(0), [customer(50, 50)])
        monitor.observe(at(10), [customer(50, 50)])
        self.assertEqual(monitor.snapshot()["tables"][0]["state"], "occupied")
        monitor.observe(at(70), [customer(50, 50)])
        self.assertEqual(monitor.snapshot()["tables"][0]["state"], "unattended")
        events = monitor.observe(at(75), [customer(50, 50), waiter(60, 60)])
        self.assertEqual(self.types(events), [("a", "table_attended")])
        snap = monitor.snapshot()
        self.assertEqual(snap["tables"][0]["state"], "attended")
        self.assertEqual(snap["counts"], {"tables": 1, "occupied": 1, "free": 0, "unattended": 0})
        monitor.observe(at(100), [customer(50, 50)])
        self.assertEqual(monitor.snapshot()["tables"][0]["state"], "attended")
        monitor.observe(at(106), [customer(50, 50)])
        self.assertEqual(monitor.snapshot()["tables"][0]["state"], "occupied")

    def test_unattended_after_threshold_then_closed_by_waiter(self):
        self.monitor.observe(at(0), [customer(50, 50)])
        events = self.monitor.observe(at(10), [customer(50, 50)])
        self.assertEqual(self.types(events), [("a", "table_occupied")])
        self.assertEqual(self.monitor.observe(at(899), [customer(50, 50)]), [])
        events = self.monitor.observe(at(900), [customer(50, 50)])
        self.assertEqual(self.types(events), [("a", "table_unattended")])
        self.assertEqual(events[0]["secondsSinceService"], 900)
        snap = self.monitor.snapshot()
        self.assertEqual(snap["counts"]["unattended"], 1)
        self.assertEqual(snap["tables"][0]["state"], "unattended")
        # Sigue sin atención: no se repite la alerta.
        self.assertEqual(self.monitor.observe(at(1000), [customer(50, 50)]), [])
        events = self.monitor.observe(at(1010), [customer(50, 50), waiter(60, 60)])
        self.assertEqual(self.types(events), [("a", "table_attended")])
        self.assertEqual(events[0]["reason"], "waiter_present")
        # El temporizador vuelve a empezar desde la visita del mesero.
        self.assertEqual(self.monitor.observe(at(1900), [customer(50, 50)]), [])
        self.assertEqual(
            self.types(self.monitor.observe(at(1910), [customer(50, 50)])), [("a", "table_unattended")]
        )

    def test_waiter_visit_resets_timer_before_alert(self):
        self.monitor.observe(at(0), [customer(50, 50)])
        self.monitor.observe(at(10), [customer(50, 50)])
        self.monitor.observe(at(600), [customer(50, 50), waiter(50, 50)])
        self.assertEqual(self.monitor.observe(at(1400), [customer(50, 50)]), [])
        self.assertEqual(
            self.types(self.monitor.observe(at(1500), [customer(50, 50)])), [("a", "table_unattended")]
        )

    def test_table_freed_closes_alert_with_hysteresis(self):
        self.monitor.observe(at(0), [customer(50, 50)])
        self.monitor.observe(at(10), [customer(50, 50)])
        self.monitor.observe(at(900), [customer(50, 50)])
        self.assertEqual(self.monitor.observe(at(930), []), [])  # máscara perdida un momento
        self.assertEqual(self.monitor.observe(at(940), [customer(50, 50)]), [])
        self.assertEqual(self.monitor.observe(at(950), []), [])
        events = self.monitor.observe(at(1010), [])
        self.assertEqual(self.types(events), [("a", "table_attended"), ("a", "table_freed")])
        self.assertEqual(events[0]["reason"], "table_empty")
        self.assertEqual(self.monitor.snapshot()["counts"]["occupied"], 0)

    def test_out_of_order_frames_are_ignored(self):
        self.monitor.observe(at(10), [customer(50, 50)])
        self.assertEqual(self.monitor.observe(at(5), [customer(50, 50)]), [])

    def test_api_event_contract(self):
        analysis = str(uuid4())
        self.monitor.observe(at(0), [customer(50, 50)], frame_seq=1)
        occupied = self.monitor.observe(at(10), [customer(50, 50)], frame_seq=2)[0]
        body = api_event(occupied, analysis_id=analysis)
        self.assertEqual(body["eventType"], "table_occupied")
        self.assertEqual(body["source"], "sam2-live")
        self.assertEqual(body["payload"], {"inference": True, "frameIndex": 2, "secondsSinceService": 10.0})
        self.assertEqual(body, api_event(occupied, analysis_id=analysis))  # ID estable
        self.assertIsNone(api_event({**occupied, "type": "table_freed"}, analysis_id=analysis))


if __name__ == "__main__":
    unittest.main()
