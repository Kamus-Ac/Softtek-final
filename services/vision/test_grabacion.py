"""Grabación continua y fuente OpenCV sin cámara ni FFmpeg reales."""

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from capture import OpenCVSource
from grabacion import RecordingError, SegmentRecorder

T0 = datetime(2026, 12, 7, 8, 0, tzinfo=timezone.utc)


class Frame:
    def __init__(self, seconds, jpeg=b"\xff\xd8x\xff\xd9"):
        self.captured_at = (
            (T0 + timedelta(seconds=seconds)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        )
        self.jpeg = jpeg


def fake_encoder(frames, fps, output):
    output.write_bytes(b"\x00\x00\x00\x18ftypisom" + bytes(len(frames)))
    fake_encoder.calls.append((len(frames), round(fps, 2)))


class FakeUploader:
    def __init__(self, fail=None):
        self.fail = fail
        self.uploaded = []

    def upload(self, mp4, meta):
        if self.fail is not None:
            raise self.fail
        self.uploaded.append((mp4.name, meta))
        return {"id": "x"}


class SegmentRecorderTests(unittest.TestCase):
    def setUp(self):
        fake_encoder.calls = []
        self.tmp = tempfile.TemporaryDirectory()
        self.queue = Path(self.tmp.name) / "pendientes"

    def tearDown(self):
        self.tmp.cleanup()

    def record(self, uploader, seconds, **kwargs):
        rec = SegmentRecorder(
            uploader,
            segment_sec=60,
            queue_dir=self.queue,
            encoder=fake_encoder,
            log=lambda _m: None,
            **kwargs,
        )
        for t in seconds:
            rec.add(Frame(t))
        rec.close()
        return rec

    def test_splits_in_blocks_uploads_and_cleans_queue(self):
        uploader = FakeUploader()
        rec = self.record(uploader, [i * 0.25 for i in range(0, 600)])  # 150 s a 4 fps
        self.assertEqual([n for n, _ in fake_encoder.calls], [240, 240, 120])
        self.assertEqual(fake_encoder.calls[0][1], 4.0)  # fps real del bloque
        self.assertEqual(len(uploader.uploaded), 3)
        first_meta = uploader.uploaded[0][1]
        self.assertEqual(first_meta["startedAt"], "2026-12-07T08:00:00.000Z")
        self.assertEqual(first_meta["frames"], 240)
        self.assertEqual(list(self.queue.iterdir()), [])
        self.assertEqual(rec.stats["uploaded"], 3)

    def test_api_down_keeps_blocks_and_retries_later(self):
        uploader = FakeUploader(fail=RecordingError("sin conexión"))
        rec = self.record(uploader, [0, 30, 61, 90])
        self.assertEqual(rec.stats["pending"], 2)
        uploader.fail = None
        rec.flush()
        self.assertEqual(len(uploader.uploaded), 2)
        self.assertEqual(rec.stats["pending"], 0)

    def test_permanent_rejection_is_set_aside(self):
        uploader = FakeUploader(fail=RecordingError("HTTP 400", retryable=False))
        rec = self.record(uploader, [0, 30, 61])
        self.assertEqual(rec.stats["pending"], 0)
        self.assertEqual(len(list(self.queue.glob("rechazado-*.mp4"))), 2)

    def test_keep_local_copy(self):
        self.record(FakeUploader(), [0, 10], keep_local=True)
        kept = list((self.queue.parent / "subidas").glob("*.json"))
        self.assertEqual(len(kept), 1)
        self.assertEqual(json.loads(kept[0].read_text())["frames"], 2)


class FakeCapture:
    def __init__(self, frames):
        self.frames = list(frames)
        self.released = False

    def isOpened(self):
        return True

    def read(self):
        if not self.frames:
            return False, None
        return True, self.frames.pop(0)

    def release(self):
        self.released = True


class OpenCVSourceTests(unittest.TestCase):
    def test_reconnects_with_backoff_and_never_labels_with_url(self):
        try:
            import cv2  # noqa: F401
            import numpy as np
        except ImportError:
            self.skipTest("requiere numpy y opencv")
        image = np.zeros((480, 640, 3), dtype=np.uint8)
        captures = [FakeCapture([image]), FakeCapture([image, image])]
        source = OpenCVSource(
            "rtsp://usuario:secreto@10.0.0.5/stream", source="rtsp", opener=lambda _d: captures.pop(0)
        )
        first = source.next_frame()
        self.assertTrue(first.jpeg.startswith(b"\xff\xd8"))
        self.assertEqual(first.source, "rtsp")
        self.assertNotIn("secreto", first.source_label)
        self.assertIsNone(source.next_frame())  # la cámara dejó de entregar cuadros
        self.assertGreater(source.next_retry_delay, 0)
        self.assertNotIn("secreto", source.last_error)
        self.assertEqual(source.next_frame().seq, 1)  # se reabrió
        self.assertEqual(source.next_retry_delay, 0)


if __name__ == "__main__":
    unittest.main()
