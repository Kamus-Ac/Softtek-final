from dataclasses import dataclass


@dataclass
class MonitorMesa:
    restaurant_id: str
    mesa_id: str
    fps: float
    umbral_seg: float
    inicio_espera: int | None = None
    alerta_activa: bool = False

    def observar(
        self, cuadro: int, cliente_presente: bool, mesero_presente: bool
    ) -> dict | None:
        if cliente_presente and not mesero_presente:
            if self.inicio_espera is None:
                self.inicio_espera = cuadro

            cuadros_espera = cuadro - self.inicio_espera
            if self.alerta_activa or cuadros_espera < self.umbral_seg * self.fps:
                return None

            self.alerta_activa = True
            return self._evento("mesa_desatendida", cuadro)

        evento = None
        if self.alerta_activa:
            evento = self._evento("mesa_desatendida_cerrada", cuadro)
            evento["motivo"] = "mesero_presente" if cliente_presente else "mesa_libre"

        self.inicio_espera = None
        self.alerta_activa = False
        return evento

    def _evento(self, tipo: str, cuadro: int) -> dict:
        assert self.inicio_espera is not None
        return {
            "tipo": tipo,
            "restaurant_id": self.restaurant_id,
            "mesa_id": self.mesa_id,
            "cuadro": cuadro,
            "desde": round(self.inicio_espera / self.fps, 3),
            "duracion_seg": round((cuadro - self.inicio_espera) / self.fps, 3),
            "severidad": "aviso",
        }
