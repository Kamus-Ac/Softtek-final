# Demo de mesa desatendida

SAM 2.1 Tiny sigue a un cliente y a un mesero a partir de las anotaciones manuales del notebook. El script considera que una persona está en la zona cuando el centro de su máscara cae dentro del polígono. Si el cliente lleva dos segundos en la zona sin un mesero, emite una alerta. La cierra cuando llega el mesero o cuando el cliente deja la zona.

## Ejecutar en Ubuntu (WSL)

Esta demo usa el entorno de SAM 2 instalado en `~/sam2/.venv`, los pesos Tiny y los JPEG numerados de `simulacion`. La instalación para CPU debe tener la corrección local que conserva las máscaras de memoria en `Float32`. Ejecuta estos comandos desde la terminal de Ubuntu.

```bash
cd ~/sam2
proyecto=/mnt/c/Users/admon/Desktop/Softtek
OMP_NUM_THREADS=4 MKL_NUM_THREADS=4 .venv/bin/python -B "$proyecto/services/vision/analizar.py" \
  --frames notebooks/videos/simulacion \
  --pesos checkpoints/sam2.1_hiera_tiny.pt \
  --config "$proyecto/services/vision/demo.json" \
  --vista-zona /tmp/softtek-zona-mesa.jpg
```

`--vista-zona` guarda una imagen del primer cuadro con el polígono dibujado. Cada evento aparece como una línea JSON en la salida estándar. Puedes agregar `> /tmp/softtek-eventos.jsonl` al comando para guardarlos. `desde` y `duracion_seg` se calculan con el índice de cada cuadro y los FPS indicados en `demo.json`, que deben coincidir con los FPS usados al extraer los JPEG.

## Ver el resultado en video

Agrega `--video-salida simulacion_anotada.mp4` al comando para guardar un MP4 local. Requiere FFmpeg y Pillow 10.1 o superior en el entorno de SAM 2. La salida muestra la máscara del cliente en naranja, la del mesero en azul y el estado de la mesa en cada cuadro. El borde cambia a rojo mientras está activa la alerta. El MP4 se construye con los JPEG a los FPS de la configuración y queda sin audio.

Para usar otro clip, ajusta el polígono, los cuadros de entrada y los puntos de cada persona en `demo.json`. Los índices empiezan en cero. Todas las coordenadas están en píxeles del cuadro original.

## Pruebas

Desde la raíz del proyecto, ejecuta `python -B -m unittest discover -s services/vision -v`. Estas pruebas solo necesitan la biblioteca estándar de Python.
