"""Pruebas de captura (simulacion.1 + digiCamControl simulado), publicador, grabador y SAM por ventanas."""

import http.server
import json
import shutil
import socketserver
import tempfile
import threading
import unittest
from pathlib import Path

from capture import (
    DEFAULT_SAMPLE_DIR,
    MAX_JPEG_BYTES,
    CapturedFrame,
    CaptureError,
    DigiCamControlSource,
    SampleFrameSource,
    validate_loopback_url,
)
from live import AuthFatalError, LivePublisher, build_live_payload, run_live_session
from live_sam import WindowedSamEngine, load_seeds
from recorder import ClipRecorder, RecorderError

MINI_JPEG_A = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
MINI_JPEG_B = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x02\x00\x02\x00\x00\xff\xd9"


class _MockServer:
    """Servidor HTTP local en 127.0.0.1 para simular digiCamControl y FastAPI /vision/live."""

    def __init__(self, handler_fn):
        self.handler_fn = handler_fn

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self_h):
                self.handler_fn("GET", self_h)

            def do_POST(self_h):
                self.handler_fn("POST", self_h)

            def log_message(self_h, format, *args):
                pass

        self.httpd = socketserver.TCPServer(("127.0.0.1", 0), Handler)
        self.port = self.httpd.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}"
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class SampleSourceTests(unittest.TestCase):
    def test_sample_source_reads_simulacion_and_marks_as_test(self):
        src = SampleFrameSource(DEFAULT_SAMPLE_DIR, fps=4.0, loop=False)
        frames = []
        while (frame := src.next_frame()) is not None:
            frames.append(frame)
        self.assertEqual(len(frames), 25)
        self.assertEqual(frames[0].source, "sample")
        self.assertIn("prueba", frames[0].source_label.lower())
        self.assertEqual(frames[0].seq, 0)
        self.assertEqual(frames[-1].seq, 24)
        self.assertEqual(frames[0].file_index, 0)


class DigiCamSourceTests(unittest.TestCase):
    def test_rejects_non_loopback_url(self):
        with self.assertRaises(CaptureError):
            validate_loopback_url("http://192.168.1.50:5513/liveview.jpg")
        with self.assertRaises(CaptureError):
            validate_loopback_url("https://127.0.0.1:5513/liveview.jpg")

    def test_changing_frames_stale_liveview_off_and_recovery(self):
        state = {"mode": "live_a", "status_text": "active"}

        def handle(method, h):
            if h.path == "/status":
                body = state["status_text"].encode("utf-8")
                h.send_response(200)
                h.send_header("Content-Type", "text/plain")
                h.end_headers()
                h.wfile.write(body)
                return
            if state["mode"] == "http_503":
                h.send_response(503)
                h.end_headers()
                return
            jpeg = MINI_JPEG_A if state["mode"] == "live_a" else MINI_JPEG_B
            h.send_response(200)
            h.send_header("Content-Type", "image/jpeg")
            h.end_headers()
            h.wfile.write(jpeg)

        server = _MockServer(handle)
        now = [100.0]
        try:
            src = DigiCamControlSource(
                server.url + "/liveview.jpg",
                status_url=server.url + "/status",
                stale_after=3.0,
                clock=lambda: now[0],
            )
            # 1. Primer cuadro fresco
            f0 = src.next_frame()
            self.assertIsNotNone(f0)
            self.assertEqual(f0.signal, "live")
            self.assertEqual(f0.source, "usb")

            # 2. Escena inmóvil confirmada por status=active dentro de stale_after
            now[0] = 101.0
            f1 = src.next_frame()
            self.assertIsNotNone(f1)
            self.assertEqual(f1.signal, "still")

            # 3. Mismo JPEG superando stale_after -> no se fecha ni publica
            now[0] = 104.5
            self.assertIsNone(src.next_frame())
            self.assertEqual(src.last_signal, "stale")
            self.assertGreater(src.next_retry_delay, 0.0)

            # 4. Salida de Live View mientras digiCamControl sirve el último JPEG
            state["status_text"] = "off"
            self.assertIsNone(src.next_frame())
            self.assertEqual(src.last_signal, "liveview_off")

            # 5. HTTP 503 (Live View apagado)
            state["mode"] = "http_503"
            self.assertIsNone(src.next_frame())
            self.assertEqual(src.last_signal, "liveview_off")

            # 6. Recuperación con nuevo cuadro cambiante
            state["mode"] = "live_b"
            state["status_text"] = "active"
            now[0] = 106.0
            f2 = src.next_frame()
            self.assertIsNotNone(f2)
            self.assertEqual(f2.signal, "live")
            self.assertEqual(src.next_retry_delay, 0.0)
        finally:
            server.close()

    def test_disconnected_camera_uses_bounded_backoff(self):
        src = DigiCamControlSource(
            "http://127.0.0.1:1/liveview.jpg", timeout=0.1, min_backoff=0.25, max_backoff=1.0
        )
        delays = []
        for _ in range(4):
            self.assertIsNone(src.next_frame())
            self.assertEqual(src.last_signal, "disconnected")
            delays.append(src.next_retry_delay)
        self.assertEqual(delays, [0.25, 0.5, 1.0, 1.0])


class LivePublisherAndSessionTests(unittest.TestCase):
    def test_payload_rules_match_sol01_contract(self):
        frame = CapturedFrame(
            seq=3,
            source="sample",
            source_label="simulacion.1 (prueba)",
            captured_at="2026-12-02T17:00:00.000Z",
            jpeg=MINI_JPEG_A,
            digest="abc",
        )
        # disabled omite annotatedJpeg aunque se pase
        p_disabled = build_live_payload(frame, analysis_status="disabled", annotated_jpeg=MINI_JPEG_B)
        self.assertNotIn("annotatedJpeg", p_disabled)
        self.assertEqual(p_disabled["frameSeq"], 3)
        self.assertEqual(p_disabled["analysisStatus"], "disabled")

        # ready exige annotatedJpeg
        with self.assertRaises(ValueError):
            build_live_payload(frame, analysis_status="ready", annotated_jpeg=None)
        p_ready = build_live_payload(frame, analysis_status="ready", annotated_jpeg=MINI_JPEG_B)
        self.assertIn("annotatedJpeg", p_ready)

        # JPEG > 700000 B rechazado
        big = CapturedFrame(
            0, "sample", "big", frame.captured_at, b"\xff\xd8" + b"0" * MAX_JPEG_BYTES + b"\xff\xd9", "d"
        )
        with self.assertRaises(ValueError):
            build_live_payload(big)

    def test_publisher_handles_200_409_429_and_fatal_401(self):
        responses = [200, 409, 429, 401]
        received = []

        def handle(method, h):
            length = int(h.headers.get("Content-Length", "0"))
            body = json.loads(h.rfile.read(length))
            received.append((h.headers.get("Authorization"), body))
            code = responses.pop(0)
            h.send_response(code)
            h.send_header("Content-Type", "application/json")
            h.end_headers()
            h.wfile.write(b'{"ok":true}' if code == 200 else b'{"error":"x"}')

        server = _MockServer(handle)
        try:
            pub = LivePublisher(server.url, "a" * 64, "demo")
            frame = CapturedFrame(
                0, "sample", "simulacion.1 (prueba)", "2026-12-02T17:00:00.000Z", MINI_JPEG_A, "d"
            )
            self.assertTrue(pub.publish(frame).ok)
            r409 = pub.publish(frame)
            self.assertTrue(r409.conflict)
            r429 = pub.publish(frame)
            self.assertTrue(r429.retryable)
            self.assertGreater(pub.retry_delay, 0.0)
            with self.assertRaises(AuthFatalError):
                pub.publish(frame)
            self.assertEqual(received[0][0], "Bearer " + "a" * 64)
        finally:
            server.close()

    def test_session_degrades_gracefully_when_sam_fails(self):
        posted = []

        def handle(method, h):
            length = int(h.headers.get("Content-Length", "0"))
            posted.append(json.loads(h.rfile.read(length)))
            h.send_response(200)
            h.end_headers()
            h.wfile.write(b'{"ok":true}')

        server = _MockServer(handle)
        try:
            src = SampleFrameSource(DEFAULT_SAMPLE_DIR, fps=4.0, loop=False)
            pub = LivePublisher(server.url, "b" * 64, "demo")
            demo_json = Path(__file__).resolve().parent / "demo.json"
            # Pesos inexistentes -> WindowedSamEngine degrada limpiamente sin bloquear ni perder la vista limpia
            engine = WindowedSamEngine(Path("no-existe.pt"), demo_json, window_frames=2)
            stats = run_live_session(
                src,
                pub,
                fps=4.0,
                max_frames=4,
                sam_engine=engine,
                sleep=lambda _: __import__("time").sleep(0.05),
            )
            self.assertEqual(stats["captured"], 4)
            self.assertEqual(stats["published"], 4)
            self.assertTrue(all(p["analysisStatus"] in ("pending", "degraded") for p in posted))
            self.assertIn("degraded", [p["analysisStatus"] for p in posted])
            self.assertTrue(all("annotatedJpeg" not in p for p in posted))
        finally:
            server.close()

    def test_slow_sam_does_not_block_live_original_stream(self):
        posted = []

        def handle(method, h):
            length = int(h.headers.get("Content-Length", "0"))
            posted.append(json.loads(h.rfile.read(length)))
            h.send_response(200)
            h.end_headers()
            h.wfile.write(b'{"ok":true}')

        class SlowFakeSam:
            window_frames = 2
            avg_inference_fps = 0.06
            avg_latency_ms = 15000.0

            def process_window(self, frames):
                __import__("time").sleep(0.8)
                return []

        server = _MockServer(handle)
        try:
            src = SampleFrameSource(DEFAULT_SAMPLE_DIR, fps=4.0, loop=False)
            pub = LivePublisher(server.url, "c" * 64, "demo")
            t0 = __import__("time").monotonic()
            stats = run_live_session(
                src,
                pub,
                fps=4.0,
                max_frames=5,
                sam_engine=SlowFakeSam(),
                sleep=lambda _: None,
            )
            elapsed = __import__("time").monotonic() - t0
            self.assertEqual(stats["captured"], 5)
            self.assertEqual(stats["published"], 5)
            # No se bloqueó esperando los 0.8 s de cada ventana
            self.assertLess(elapsed, 0.55)
            # frameSeq estrictamente creciente y sin annotatedJpeg vencido
            self.assertEqual([p["frameSeq"] for p in posted], [0, 1, 2, 3, 4])
            self.assertTrue(all(p["analysisStatus"] == "pending" for p in posted))
            self.assertTrue(all("annotatedJpeg" not in p for p in posted))
        finally:
            server.close()

    def test_annotated_dir_publishes_ready_and_falls_back_to_pending(self):
        posted = []

        def handle(method, h):
            length = int(h.headers.get("Content-Length", "0"))
            posted.append(json.loads(h.rfile.read(length)))
            h.send_response(200)
            h.end_headers()
            h.wfile.write(b'{"ok":true}')

        server = _MockServer(handle)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                ann_dir = Path(tmp)
                (ann_dir / "00000.jpg").write_bytes(MINI_JPEG_B)
                # 00001.jpg ausente a propósito -> debe caer a pending sin annotatedJpeg
                src = SampleFrameSource(DEFAULT_SAMPLE_DIR, fps=4.0, loop=False)
                pub = LivePublisher(server.url, "d" * 64, "demo")
                stats = run_live_session(
                    src,
                    pub,
                    fps=4.0,
                    max_frames=2,
                    annotated_dir=ann_dir,
                    sleep=lambda _: None,
                )
                self.assertEqual(stats["published"], 2)
                self.assertEqual(stats["annotated_published"], 1)
                self.assertEqual(posted[0]["analysisStatus"], "ready")
                self.assertIn("annotatedJpeg", posted[0])
                self.assertEqual(posted[1]["analysisStatus"], "pending")
                self.assertNotIn("annotatedJpeg", posted[1])
        finally:
            server.close()


class RecorderAndSeedsTests(unittest.TestCase):
    def test_load_seeds_supports_demo_json_and_hot_reload(self):
        with tempfile.TemporaryDirectory() as tmp:
            seeds_file = Path(tmp) / "seeds.json"
            seeds_file.write_text(
                json.dumps(
                    {
                        "tables": [{"id": 100, "label": "Mesa 2", "points": [[300, 250]]}],
                        "people": [{"id": 1, "label": "Persona 1", "points": [[500, 255]], "enter_frame": 0}],
                    }
                ),
                encoding="utf-8",
            )
            seeds, _ = load_seeds(seeds_file)
            self.assertEqual(len(seeds), 2)
            self.assertTrue(seeds[0].fixed)

            # Simular adición de una nueva persona después de arrancar
            engine = WindowedSamEngine(Path("no-existe.pt"), seeds_file, window_frames=4)
            seeds_file.write_text(
                json.dumps(
                    {
                        "tables": [{"id": 100, "label": "Mesa 2", "points": [[300, 250]]}],
                        "people": [
                            {"id": 1, "label": "Persona 1", "points": [[500, 255]], "enter_frame": 0},
                            {"id": 2, "label": "Persona 2", "points": [[70, 350]], "enter_frame": 4},
                        ],
                    }
                ),
                encoding="utf-8",
            )
            engine._seeds_mtime = -1.0  # forzar recarga determinista en sistemas con mtime grueso
            self.assertTrue(engine.reload_seeds_if_changed())
            self.assertEqual(len(engine._seeds), 3)

    def test_recorder_enforces_byte_limit_and_exports_playable_mp4(self):
        with tempfile.TemporaryDirectory() as tmp:
            rec = ClipRecorder(Path(tmp), fps=5.0, max_duration_sec=10.0, max_bytes=len(MINI_JPEG_A) * 2)
            if not shutil.which("ffmpeg"):
                with self.assertRaises(RecorderError):
                    rec.start("test.mp4")
                return
            rec.start("test.mp4")
            self.assertTrue(rec.add_frame(MINI_JPEG_A))
            self.assertTrue(rec.add_frame(MINI_JPEG_A))
            # El tercero excede max_bytes -> devuelve False
            self.assertFalse(rec.add_frame(MINI_JPEG_A))
            rec.stop()

        # Prueba con cuadros reales de simulacion.1 si ffmpeg está en PATH
        if shutil.which("ffmpeg"):
            with tempfile.TemporaryDirectory() as tmp:
                src = SampleFrameSource(DEFAULT_SAMPLE_DIR, fps=5.0, loop=False)
                rec = ClipRecorder(Path(tmp), fps=5.0, max_duration_sec=10.0)
                rec.start("simulacion-clip.mp4")
                for _ in range(5):
                    f = src.next_frame()
                    self.assertIsNotNone(f)
                    self.assertTrue(rec.add_frame(f.jpeg))
                summary = rec.stop("manual")
                self.assertEqual(summary.frame_count, 5)
                self.assertGreater(summary.size_bytes, 0)
                self.assertTrue(summary.verified_playable)


if __name__ == "__main__":
    unittest.main()
