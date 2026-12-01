import argparse
import json
import math
import os
import shutil
import sys
from contextlib import ExitStack, nullcontext
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID, uuid4

from bridge import DEFAULT_OUTBOX, BetaClient, BridgeError, Outbox, parse_timestamp, tracked_event
from mesa import MonitorMesa


def _main(resources) -> None:
    parser = argparse.ArgumentParser(description="Detecta una mesa desatendida con SAM 2.1.")
    parser.add_argument("--frames", type=Path, required=True, help="Carpeta de JPEG numerados")
    parser.add_argument("--pesos", type=Path, required=True, help="Archivo SAM 2.1 Tiny")
    parser.add_argument("--config", type=Path, required=True, help="Calibración de la mesa en JSON")
    parser.add_argument("--vista-zona", type=Path, help="Imagen del primer cuadro con la zona marcada")
    parser.add_argument("--video-salida", type=Path, help="Exporta un MP4 anotado para la demo")
    parser.add_argument("--beta-api", help="Origen de la API beta; envía solo eventos, no video")
    parser.add_argument(
        "--analysis-id", default=str(uuid4()), help="UUID estable para reanudar una misma ejecución"
    )
    parser.add_argument(
        "--started-at",
        default=datetime.now(timezone.utc).isoformat(),
        help="Inicio del clip RFC3339 con zona",
    )
    parser.add_argument("--outbox", type=Path, help="Cola SQLite local de eventos pendientes")
    args = parser.parse_args()

    try:
        config = json.loads(args.config.read_text(encoding="utf-8"))
        frames = sorted(
            (
                path
                for path in args.frames.iterdir()
                if path.is_file() and path.suffix.lower() in (".jpg", ".jpeg")
            ),
            key=lambda path: int(path.stem),
        )
        fps = float(config["fps"])
        umbral = float(config["umbral_seg"])
        if not math.isfinite(fps) or not math.isfinite(umbral) or min(fps, umbral) <= 0:
            raise ValueError("fps y umbral_seg deben ser positivos y finitos")
        if not frames:
            raise ValueError("la carpeta debe contener al menos un JPEG numerado")
        if len({int(path.stem) for path in frames}) != len(frames):
            raise ValueError("cada JPEG debe tener un número único")
        if not args.pesos.is_file():
            raise ValueError(f"no se encontraron los pesos en {args.pesos}")
        if args.video_salida:
            if args.video_salida.suffix.lower() != ".mp4" or not args.video_salida.parent.is_dir():
                raise ValueError("--video-salida requiere una ruta MP4 en una carpeta existente")
            if args.video_salida.exists():
                raise ValueError(f"el archivo ya existe: {args.video_salida}")
            if not shutil.which("ffmpeg"):
                raise ValueError("--video-salida requiere FFmpeg")
        cliente, mesero = config["cliente"], config["mesero"]
        if cliente["id"] == mesero["id"]:
            raise ValueError("el cliente y el mesero deben tener IDs distintos")
        for persona in (cliente, mesero):
            if not 0 <= persona["cuadro"] < len(frames) or not persona["puntos"]:
                raise ValueError("cada anotación debe tener puntos y un índice de cuadro válido")
        zona = [tuple(punto) for punto in config["zona"]]
        if len(zona) < 3:
            raise ValueError("la zona debe tener al menos tres vértices")
        monitor = MonitorMesa(config["restaurant_id"], config["mesa_id"], fps, umbral)
        bridge_client = outbox = None
        if args.beta_api:
            UUID(args.analysis_id)
            parse_timestamp(args.started_at)
            bridge_client = BetaClient(
                args.beta_api, os.environ.get("BETA_VISION_TOKEN", ""), config["restaurant_id"]
            )
            remote = bridge_client.config()
            if not any(t["id"] == config["mesa_id"] for t in remote["tables"]):
                raise ValueError("la mesa de la calibración no existe en la beta")
            if float(remote["thresholdSeconds"]) != umbral:
                raise ValueError("el umbral local no coincide con Gestión; exporta de nuevo la calibración")
            outbox = Outbox(args.outbox or DEFAULT_OUTBOX)
            resources.callback(outbox.close)
            print(
                f"Puente beta: analysis_id={args.analysis_id}, started_at={args.started_at}", file=sys.stderr
            )
    except (BridgeError, OSError, KeyError, TypeError, ValueError) as error:
        parser.error(str(error))

    import numpy as np
    from PIL import Image, ImageDraw
    from sam2.build_sam import build_sam2_video_predictor

    with Image.open(frames[0]) as imagen:
        mascara_zona = Image.new("1", imagen.size)
        ImageDraw.Draw(mascara_zona).polygon(zona, fill=1)
        zona_pixels = np.asarray(mascara_zona)
        if args.vista_zona:
            vista = imagen.convert("RGBA")
            capa = Image.new("RGBA", vista.size)
            ImageDraw.Draw(capa).polygon(zona, fill=(30, 180, 90, 70), outline=(30, 180, 90, 255), width=3)
            Image.alpha_composite(vista, capa).convert("RGB").save(args.vista_zona)

    predictor = build_sam2_video_predictor(
        "configs/sam2.1/sam2.1_hiera_t.yaml",
        str(args.pesos),
        device="cpu",
        apply_postprocessing=False,
    )
    estado = predictor.init_state(str(args.frames))
    entradas = {}
    for persona in (cliente, mesero):
        obj_id, cuadro = persona["id"], persona["cuadro"]
        puntos = np.asarray(persona["puntos"], dtype=np.float32)
        entradas[obj_id] = cuadro
        predictor.add_new_points_or_box(
            inference_state=estado,
            frame_idx=cuadro,
            obj_id=obj_id,
            points=puntos,
            labels=np.ones(len(puntos), dtype=np.int32),
        )

    if args.video_salida:
        from video import dibujar_cuadro, exportar_video

    roles = {cliente["id"]: "Cliente", mesero["id"]: "Mesero"}
    carpeta = TemporaryDirectory(dir=args.video_salida.parent) if args.video_salida else nullcontext()
    with carpeta as temporal:
        for cuadro, ids, mascaras in predictor.propagate_in_video(estado, start_frame_idx=0):
            presentes = set()
            mascaras_visibles = {}
            for obj_id, mascara in zip(ids, mascaras):
                if cuadro < entradas[obj_id]:
                    continue
                pixeles = (mascara[0] > 0).cpu().numpy()
                filas, columnas = np.nonzero(pixeles)
                if filas.size:
                    if zona_pixels[int(filas.mean()), int(columnas.mean())]:
                        presentes.add(obj_id)
                    if temporal:
                        mascaras_visibles[roles[obj_id]] = pixeles

            cliente_presente = cliente["id"] in presentes
            mesero_presente = mesero["id"] in presentes
            evento = monitor.observar(cuadro, cliente_presente, mesero_presente)
            if evento is not None:
                print(json.dumps(evento, ensure_ascii=False), flush=True)
                if bridge_client:
                    converted = tracked_event(
                        evento,
                        restaurant_id=config["restaurant_id"],
                        fps=fps,
                        analysis_id=args.analysis_id,
                        started_at=args.started_at,
                    )
                    outbox.enqueue(bridge_client, converted)
                    try:
                        outbox.flush(bridge_client)
                    except BridgeError as error:
                        print(f"Evento conservado en cola: {error}", file=sys.stderr)

            if temporal:
                estado_mesa = "Mesa libre"
                if monitor.alerta_activa:
                    estado_mesa = "Mesa desatendida"
                elif cliente_presente:
                    estado_mesa = "Mesa atendida" if mesero_presente else "Mesa ocupada"
                imagen = dibujar_cuadro(frames[cuadro], zona, mascaras_visibles, estado_mesa, cuadro / fps)
                imagen.save(Path(temporal) / f"{cuadro:08d}.png")

        if temporal:
            exportar_video(Path(temporal), args.video_salida, fps)
    if outbox:
        pending = len(outbox.pending(bridge_client))
        if pending:
            parser.exit(2, f"Análisis terminado con {pending} eventos pendientes. Ejecuta bridge.py flush.\n")


def main() -> None:
    with ExitStack() as resources:
        _main(resources)


if __name__ == "__main__":
    main()
