"""Fotos subidas desde Gestión (portada del restaurante y platillos).

Se guardan en disco (`uploads_directory/<restaurante>/<hex>.<ext>`), sin tablas
nuevas: la URL resultante (``/media/<restaurante>/<archivo>``) se guarda en
``restaurant_images`` o ``product_images`` igual que una URL pegada a mano.
En Railway el directorio vive en el volumen montado en ``/data``. La web
pública reenvía ``/media/*`` a la API, así que la ruta funciona en Zomak-Go,
Gestión y la página digital sin cambiar cómo se validan las fotos.
"""

import re
from pathlib import Path
from uuid import uuid4

from restaurant_backend.core.errors import require

MAX_IMAGE_BYTES = 1_900_000
NAME_RE = re.compile(r"^[0-9a-f]{32}\.(?:jpg|png|webp)$")
RID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
MEDIA_TYPES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


def image_kind(data: bytes) -> str | None:
    """Extensión según la firma del archivo; no se confía en el Content-Type."""
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def save(root: Path, rid: str, data: bytes) -> str:
    require(RID_RE.fullmatch(rid) is not None, "Restaurante inválido")
    require(0 < len(data) <= MAX_IMAGE_BYTES, "La foto debe pesar menos de 1.9 MB", 413)
    kind = image_kind(data)
    require(kind is not None, "La foto debe ser JPG, PNG o WebP", 415)
    folder = Path(root) / rid
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid4().hex}.{kind}"
    temporary = folder / (name + ".part")
    temporary.write_bytes(data)
    temporary.replace(folder / name)
    return f"/media/{rid}/{name}"


def path_for(root: Path, rid: str, name: str) -> tuple[Path, str]:
    require(
        RID_RE.fullmatch(rid) is not None and NAME_RE.fullmatch(name) is not None, "Foto no encontrada", 404
    )
    path = Path(root) / rid / name
    require(path.is_file(), "Foto no encontrada", 404)
    return path, MEDIA_TYPES[name.rsplit(".", 1)[1]]
