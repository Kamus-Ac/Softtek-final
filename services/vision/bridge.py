"""Puente SAM → beta. Solo biblioteca estándar; nunca envía imágenes ni video."""

import argparse
import json
import math
import os
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID, uuid5

DEFAULT_OUTBOX = Path(__file__).resolve().parent / "data" / "vision-outbox.sqlite"


class BridgeError(Exception):
    """Fallo de transporte/contrato sin incluir credenciales en el mensaje."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise BridgeError("La API redirige la petición; usa su URL final explícita")


def api_url(value):
    parsed = urlsplit(value)
    if (
        parsed.scheme not in ("http", "https")
        or not parsed.hostname
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
        or parsed.path not in ("", "/")
    ):
        raise ValueError("La API debe ser un origen http(s), sin ruta, usuario ni parámetros")
    if parsed.scheme == "http" and parsed.hostname not in ("localhost", "127.0.0.1", "::1"):
        raise ValueError("Usa HTTPS para una API fuera de localhost")
    return value.rstrip("/")


def parse_timestamp(value):
    result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if result.tzinfo is None or result.utcoffset() is None:
        raise ValueError("La fecha debe incluir zona horaria")
    return result.astimezone(timezone.utc)


def tracked_event(event, *, restaurant_id, fps, analysis_id, started_at):
    """Convierte la salida histórica de MonitorMesa sin cambiar su contrato."""
    if not math.isfinite(fps) or fps <= 0:
        raise ValueError("fps debe ser positivo y finito")
    analysis = UUID(str(analysis_id))
    started = parse_timestamp(started_at)
    if event.get("restaurant_id") != restaurant_id:
        raise ValueError("El evento pertenece a otro restaurante")
    event_type = {"mesa_desatendida": "table_unattended", "mesa_desatendida_cerrada": "table_attended"}.get(
        event.get("tipo")
    )
    if not event_type:
        raise ValueError("Tipo de evento de MonitorMesa desconocido")
    frame = event.get("cuadro")
    duration = event.get("duracion_seg")
    since = event.get("desde")
    if (
        isinstance(frame, bool)
        or not isinstance(frame, int)
        or frame < 0
        or frame > 1000000000
        or isinstance(duration, bool)
        or not isinstance(duration, (int, float))
        or not math.isfinite(duration)
        or not 0 <= duration <= 86400
        or isinstance(since, bool)
        or not isinstance(since, (int, float))
        or not math.isfinite(since)
        or since < 0
        or abs(since + duration - frame / fps) > 0.01
    ):
        raise ValueError("Cuadro o duración del evento inválidos")
    table_id = event.get("mesa_id")
    if not isinstance(table_id, str) or not table_id.strip() or len(table_id) > 200:
        raise ValueError("Mesa inválida")
    payload = {"inference": True, "frameIndex": frame, "secondsSinceService": duration}
    if event_type == "table_attended":
        reason = {"mesero_presente": "waiter_present", "mesa_libre": "table_empty"}.get(event.get("motivo"))
        if not reason:
            raise ValueError("Motivo de cierre desconocido")
        payload["reason"] = reason
    return {
        "eventId": str(uuid5(analysis, f"{table_id}:{frame}:{event_type}")),
        "analysisId": str(analysis),
        "tableId": table_id,
        "eventType": event_type,
        "occurredAt": (started + timedelta(seconds=frame / fps))
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z"),
        "source": "sam2-annotated-video",
        "payload": payload,
    }


class BetaClient:
    def __init__(self, api, token, restaurant_id, *, timeout=5, attempts=3):
        self.api = api_url(api)
        if not token or not token.strip() or "\n" in token or "\r" in token:
            raise ValueError("Falta una credencial válida en la variable de entorno")
        self.token = token
        self.restaurant_id = restaurant_id
        self.base = "/api/restaurants/" + quote(restaurant_id, safe="") + "/vision"
        self.timeout = timeout
        self.attempts = attempts
        self.opener = build_opener(NoRedirect())

    def request(self, path, method="GET", body=None):
        data = None if body is None else json.dumps(body, allow_nan=False).encode("utf-8")
        for attempt in range(self.attempts):
            request = Request(
                self.api + path,
                data=data,
                method=method,
                headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"},
            )
            try:
                with self.opener.open(request, timeout=self.timeout) as response:
                    raw = response.read(65537)
                    if len(raw) > 65536:
                        raise BridgeError("Respuesta de API demasiado grande")
                    return json.loads(raw)
            except HTTPError as error:
                # No imprimir cuerpo/URL de respuestas que pudieran contener secretos.
                if error.code not in (429, 500, 502, 503, 504):
                    raise BridgeError(
                        f"La API rechazó la petición (HTTP {error.code}); revisa token, ámbito, mesa y umbral"
                    ) from None
                message = f"API temporalmente no disponible (HTTP {error.code})"
            except (URLError, TimeoutError, ConnectionError, OSError):
                message = "No se pudo conectar con la API"
            except (ValueError, UnicodeError):
                raise BridgeError("La API no devolvió JSON válido") from None
            if attempt + 1 < self.attempts:
                time.sleep(0.25 * 2**attempt)
        raise BridgeError(message)

    def config(self):
        return self.request(self.base + "/config")


class Outbox:
    """Persistir antes de enviar; borrar solo tras recibir el mismo eventId."""

    def __init__(self, path=DEFAULT_OUTBOX):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        # live.py usa la cola desde el hilo del análisis de mesas: una conexión
        # compartida entre hilos, serializada con un candado.
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.lock = threading.RLock()
        self.db.execute("""CREATE TABLE IF NOT EXISTS pending (
            position INTEGER PRIMARY KEY AUTOINCREMENT, api TEXT NOT NULL,
            restaurant_id TEXT NOT NULL, event_id TEXT NOT NULL, body TEXT NOT NULL,
            UNIQUE(api, restaurant_id, event_id))""")
        self.db.commit()

    def close(self):
        with self.lock:
            self.db.close()

    def enqueue(self, client, event):
        with self.lock:
            self._enqueue(client, event)

    def _enqueue(self, client, event):
        body = json.dumps(event, sort_keys=True, ensure_ascii=False, allow_nan=False)
        previous = self.db.execute(
            "SELECT body FROM pending WHERE api=? AND restaurant_id=? AND event_id=?",
            (client.api, client.restaurant_id, event["eventId"]),
        ).fetchone()
        if previous and previous[0] != body:
            raise ValueError("ID de evento repetido con distinto contenido en la cola")
        with self.db:
            self.db.execute(
                "INSERT OR IGNORE INTO pending(api, restaurant_id, event_id, body) VALUES (?, ?, ?, ?)",
                (client.api, client.restaurant_id, event["eventId"], body),
            )

    def pending(self, client):
        with self.lock:
            return self._pending(client)

    def _pending(self, client):
        return self.db.execute(
            "SELECT position, event_id, body FROM pending WHERE api=? AND restaurant_id=? ORDER BY position",
            (client.api, client.restaurant_id),
        ).fetchall()

    def flush(self, client):
        with self.lock:
            return self._flush(client)

    def _flush(self, client):
        count = 0
        for position, event_id, body in self.pending(client):
            response = client.request(client.base + "/ingest", "POST", json.loads(body))
            if (
                not isinstance(response, dict)
                or response.get("eventId") != event_id
                or not isinstance(response.get("applied"), bool)
                or not isinstance(response.get("duplicate"), bool)
            ):
                raise BridgeError("La API no confirmó el ID del evento; se conserva en la cola")
            with self.db:
                self.db.execute("DELETE FROM pending WHERE position=?", (position,))
            count += 1
        return count


def export_calibration(config, template, table_id, width, height):
    if not isinstance(width, int) or not isinstance(height, int) or min(width, height) < 2:
        raise ValueError("Indica ancho y alto reales del video")
    zone = next((z for z in config["zones"] if z["tableId"] == table_id), None)
    if zone is None or not any(t["id"] == table_id for t in config["tables"]):
        raise ValueError("Guarda primero una zona para esa mesa desde Gestión")
    # UI normaliza por ancho/alto; redondear y limitar a índices de píxel válidos.
    points = [
        [min(width - 1, round(x * width)), min(height - 1, round(y * height))] for x, y in zone["points"]
    ]
    if len(set(map(tuple, points))) < 3:
        raise ValueError("La zona queda degenerada a esta resolución")
    return {
        **template,
        "restaurant_id": config["restaurantId"],
        "mesa_id": table_id,
        "umbral_seg": config["thresholdSeconds"],
        "zona": points,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default="http://127.0.0.1:3150")
    parser.add_argument("--restaurant", default="demo")
    parser.add_argument(
        "--token-env", default="BETA_VISION_TOKEN", help="Nombre de variable, nunca el token literal"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("config", help="Consultar configuración con el token del dispositivo")
    flush = commands.add_parser("flush", help="Reenviar la cola persistente sin SAM")
    flush.add_argument("--outbox", type=Path, default=DEFAULT_OUTBOX)
    register = commands.add_parser("register", help="Registrar con una sesión de gerente o plataforma")
    register.add_argument("--name", required=True)
    commands.add_parser("devices", help="Listar dispositivos sin tokens (sesión de gerente)")
    revoke = commands.add_parser("revoke", help="Revocar dispositivo (sesión de gerente)")
    revoke.add_argument("--device", required=True)
    export = commands.add_parser("export-config", help="Combinar zona de Gestión con anotaciones SAM locales")
    export.add_argument("--template", type=Path, required=True)
    export.add_argument("--output", type=Path, required=True)
    export.add_argument("--table", required=True)
    export.add_argument("--width", type=int, required=True)
    export.add_argument("--height", type=int, required=True)
    args = parser.parse_args()
    try:
        client = BetaClient(args.api, os.environ.get(args.token_env, ""), args.restaurant)
        if args.command == "register":
            result = client.request(client.base + "/devices", "POST", {"name": args.name})
        elif args.command == "devices":
            result = client.request(client.base + "/devices")
        elif args.command == "revoke":
            result = client.request(client.base + "/devices/" + quote(args.device, safe=""), "DELETE")
        elif args.command == "flush":
            box = Outbox(args.outbox)
            try:
                result = {"sent": box.flush(client), "pending": len(box.pending(client))}
            finally:
                box.close()
        elif args.command == "export-config":
            template = json.loads(args.template.read_text(encoding="utf-8"))
            result = export_calibration(client.config(), template, args.table, args.width, args.height)
            args.output.parent.mkdir(parents=True, exist_ok=True)
            with args.output.open("x", encoding="utf-8") as output:
                json.dump(result, output, ensure_ascii=False, indent=2)
            result = {
                "saved": str(args.output),
                "note": "Revisa puntos y cuadros de cliente/mesero para este video antes de ejecutar SAM.",
            }
        else:
            result = client.config()
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (BridgeError, ValueError, OSError, KeyError) as error:
        parser.exit(1, f"Error: {error}\n")


if __name__ == "__main__":
    main()
