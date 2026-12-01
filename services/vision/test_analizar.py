import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import analizar
from bridge import BridgeError


class AnalyzerPreflightTests(unittest.TestCase):
    def test_help_does_not_require_sam_or_numpy(self):
        with (
            patch("sys.argv", ["analizar.py", "--help"]),
            contextlib.redirect_stdout(io.StringIO()) as output,
        ):
            with self.assertRaises(SystemExit) as exited:
                analizar.main()
        self.assertEqual(exited.exception.code, 0)
        self.assertIn("--beta-api", output.getvalue())

    def test_api_failure_stops_before_loading_model(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "0.jpg").touch()
            weights = root / "weights.pt"
            weights.touch()
            config = root / "config.json"
            config.write_text(
                json.dumps(
                    {
                        "restaurant_id": "demo",
                        "mesa_id": "t2",
                        "fps": 5,
                        "umbral_seg": 90,
                        "cliente": {"id": 1, "cuadro": 0, "puntos": [[1, 1]]},
                        "mesero": {"id": 2, "cuadro": 0, "puntos": [[2, 2]]},
                        "zona": [[0, 0], [1, 0], [1, 1]],
                    }
                ),
                encoding="utf-8",
            )
            args = [
                "analizar.py",
                "--frames",
                str(root),
                "--pesos",
                str(weights),
                "--config",
                str(config),
                "--beta-api",
                "http://127.0.0.1:3150",
            ]
            with (
                patch("sys.argv", args),
                patch.dict(os.environ, {"BETA_VISION_TOKEN": "demo-token"}),
                patch("analizar.BetaClient.config", side_effect=BridgeError("API no disponible")),
                contextlib.redirect_stderr(io.StringIO()) as output,
            ):
                with self.assertRaises(SystemExit) as exited:
                    analizar.main()
            self.assertEqual(exited.exception.code, 2)
            self.assertIn("API no disponible", output.getvalue())
            self.assertNotIn("Traceback", output.getvalue())


if __name__ == "__main__":
    unittest.main()
