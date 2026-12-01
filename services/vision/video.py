import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

COLORES = {"Cliente": (253, 149, 48), "Mesero": (39, 177, 247)}


def dibujar_cuadro(
    ruta: Path,
    zona: list[tuple],
    mascaras: dict,
    estado: str,
    segundos: float,
) -> Image.Image:
    with Image.open(ruta) as fuente:
        imagen = fuente.convert("RGB")

    for rol, mascara in mascaras.items():
        opacidad = Image.fromarray(mascara.astype("uint8") * 100)
        imagen.paste(COLORES[rol], (0, 0, *imagen.size), opacidad)

    fuente_texto = ImageFont.load_default(size=18)
    dibujo = ImageDraw.Draw(imagen)
    color_zona = "#ff6262" if estado == "Mesa desatendida" else "#48df97"
    dibujo.polygon(zona, outline=color_zona, width=3)
    titulo = f"{estado}  |  {segundos:.1f} s"
    ancho = int(dibujo.textlength(titulo, font=fuente_texto)) + 24
    dibujo.rounded_rectangle((10, 10, max(240, ancho + 10), 70), 8, fill="#17212b")
    dibujo.text((22, 17), titulo, font=fuente_texto, fill=color_zona)
    dibujo.text((22, 42), "Cliente", font=fuente_texto, fill=COLORES["Cliente"])
    dibujo.text((112, 42), "Mesero", font=fuente_texto, fill=COLORES["Mesero"])
    return imagen


def exportar_video(cuadros: Path, salida: Path, fps: float) -> None:
    temporal = cuadros / "resultado.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-framerate",
            str(fps),
            "-i",
            str(cuadros / "%08d.png"),
            "-vf",
            "pad=ceil(iw/2)*2:ceil(ih/2)*2",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(temporal),
        ],
        check=True,
    )
    salida.hardlink_to(temporal)
