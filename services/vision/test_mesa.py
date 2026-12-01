import unittest

from mesa import MonitorMesa


class MonitorMesaTest(unittest.TestCase):
    def setUp(self):
        self.monitor = MonitorMesa("demo", "mesa-1", fps=5, umbral_seg=2)

    def test_emite_una_alerta_al_cumplir_el_umbral(self):
        self.assertIsNone(self.monitor.observar(0, True, False))
        self.assertIsNone(self.monitor.observar(9, True, False))
        self.assertEqual(
            self.monitor.observar(10, True, False),
            {
                "tipo": "mesa_desatendida",
                "restaurant_id": "demo",
                "mesa_id": "mesa-1",
                "cuadro": 10,
                "desde": 0.0,
                "duracion_seg": 2.0,
                "severidad": "aviso",
            },
        )
        self.assertIsNone(self.monitor.observar(11, True, False))

    def test_cierra_al_llegar_el_mesero_e_inicia_otra_espera(self):
        self.monitor.observar(0, True, False)
        self.monitor.observar(10, True, False)
        cierre = self.monitor.observar(13, True, True)
        self.assertEqual(cierre["tipo"], "mesa_desatendida_cerrada")
        self.assertEqual(cierre["motivo"], "mesero_presente")
        self.assertEqual(cierre["duracion_seg"], 2.6)
        self.assertIsNone(self.monitor.observar(14, True, True))
        self.assertIsNone(self.monitor.observar(15, True, False))
        self.assertEqual(self.monitor.observar(25, True, False)["desde"], 3.0)

    def test_interrumpe_la_espera_si_la_mesa_queda_vacia(self):
        self.monitor.observar(0, True, False)
        self.assertIsNone(self.monitor.observar(9, False, False))
        self.assertIsNone(self.monitor.observar(10, True, False))
        self.assertIsNone(self.monitor.observar(19, True, False))
        self.assertEqual(self.monitor.observar(20, True, False)["desde"], 2.0)
        self.assertEqual(self.monitor.observar(21, False, False)["motivo"], "mesa_libre")

    def test_la_visita_del_mesero_reinicia_el_tiempo_antes_del_umbral(self):
        self.monitor.observar(0, True, False)
        self.assertIsNone(self.monitor.observar(9, True, True))
        self.assertIsNone(self.monitor.observar(10, True, False))
        self.assertIsNone(self.monitor.observar(19, True, False))


if __name__ == "__main__":
    unittest.main()
