#!/usr/bin/env bash
# Instala lo necesario para `live.py --mesas` en el entorno de SAM 2 (WSL/Ubuntu, CPU)
# y mide cuánto tarda un análisis. Uso, desde la raíz del repo en WSL:
#   bash services/vision/instalar_mesas.sh [ruta_a_sam2]   (por defecto ~/sam2)
set -euo pipefail
SAM2="${1:-$HOME/sam2}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
PY="$SAM2/.venv/bin/python"
CKPT="$SAM2/checkpoints"

[ -x "$PY" ] || { echo "No encuentro $PY. Indica la carpeta de sam2: bash $0 /ruta/a/sam2"; exit 1; }
mkdir -p "$CKPT"

echo "== 1/5 Herramientas de compilación (pide tu contraseña de Ubuntu si faltan)"
if ! command -v gcc >/dev/null || ! dpkg -s python3-dev >/dev/null 2>&1; then
  sudo apt-get update && sudo apt-get install -y build-essential python3-dev git
fi

echo "== 2/5 Detectron2 (Meta) en $SAM2/.venv"
if ! "$PY" -c "import detectron2" 2>/dev/null; then
  "$PY" -m pip install --upgrade pip wheel
  # Detectron2 aún importa pkg_resources, que setuptools 81+ ya no incluye.
  "$PY" -m pip install "setuptools<81"
  "$PY" -m pip install --no-build-isolation 'git+https://github.com/facebookresearch/detectron2.git'
fi
"$PY" -m pip install --quiet 'pillow>=10.1' numpy opencv-python imageio-ffmpeg

echo "== 3/5 Pesos"
[ -f "$CKPT/sam2.1_hiera_tiny.pt" ] || curl -fL -o "$CKPT/sam2.1_hiera_tiny.pt" \
  https://dl.fbaipublicfiles.com/segment_anything_2/092824/sam2.1_hiera_tiny.pt
[ -f "$CKPT/model_final_f10217.pkl" ] || curl -fL -o "$CKPT/model_final_f10217.pkl" \
  https://dl.fbaipublicfiles.com/detectron2/COCO-InstanceSegmentation/mask_rcnn_R_50_FPN_3x/137849600/model_final_f10217.pkl
[ -f "$CKPT/model_final_a6e10b.pkl" ] || curl -fL -o "$CKPT/model_final_a6e10b.pkl" \
  https://dl.fbaipublicfiles.com/detectron2/COCO-Keypoints/keypoint_rcnn_R_50_FPN_3x/137849621/model_final_a6e10b.pkl

echo "== 4/5 Comprobación"
"$PY" -c "import torch, detectron2, sam2; print('torch', torch.__version__, '| detectron2', detectron2.__version__, '| sam2 ok')"
(cd "$REPO/services/vision" && "$PY" -B -m unittest test_ocupacion test_mesas_vivo)

echo "== 5/5 Medición con un cuadro de prueba"
IMG="$(ls "$REPO"/simulacion.1/simulacion/*.jpg 2>/dev/null | head -1 || true)"
if [ -z "$IMG" ]; then echo "No hay JPEG en simulacion.1/simulacion; mide luego con: mesas_vivo.py calibrar --imagen tu_foto.jpg"; exit 0; fi
cd "$SAM2"
export OMP_NUM_THREADS=4 MKL_NUM_THREADS=4
echo "-- Solo Detectron2:"
"$PY" -B "$REPO/services/vision/mesas_vivo.py" calibrar --imagen "$IMG" --salida /tmp/mesas-detectron.jpg \
  --detectron-pesos "$CKPT/model_final_f10217.pkl"
echo "-- Detectron2 + SAM 2.1:"
"$PY" -B "$REPO/services/vision/mesas_vivo.py" calibrar --imagen "$IMG" --salida /tmp/mesas-sam.jpg \
  --detectron-pesos "$CKPT/model_final_f10217.pkl" --sam-pesos "$CKPT/sam2.1_hiera_tiny.pt"
echo "Listo. Imágenes: /tmp/mesas-detectron.jpg y /tmp/mesas-sam.jpg. El campo ms es el tiempo por análisis."
