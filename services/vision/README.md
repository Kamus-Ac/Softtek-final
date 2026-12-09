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

## Conexión con la demo unificada

El analizador ahora puede enviar su salida a la API FastAPI de `services/` sin subir imágenes.
Se mantienen SAM 2.1 Tiny y las anotaciones manuales por persona; no se agrega
identificación automática de meseros, Grounding DINO ni captura Nikon/RTSP en vivo.
Los botones de Visión en la PWA siguen siendo simulación guiada. El puente Python
es un flujo separado: sus eventos se ven en Alertas y actualizan el plano existente.

### 1. Iniciar y registrar un dispositivo

Requiere Python 3.12+ (`uv`) para la API. Desde la raíz del repositorio:

```powershell
npm run setup
npm start
```

(O solo la API: `uv run --project services python -m restaurant_backend.cli serve`.)

Desde otra terminal PowerShell, de nuevo en la raíz, inicia sesión como gerente.
Las siguientes credenciales corresponden únicamente a la demo local:

```powershell
$loginBody = @{ email = 'admin@demo.local'; password = 'demo1234' } | ConvertTo-Json
$session = Invoke-RestMethod http://127.0.0.1:3150/api/auth/login -Method Post -ContentType application/json -Body $loginBody
$env:BETA_MANAGER_TOKEN = $session.accessToken
$device = python services/vision/bridge.py --token-env BETA_MANAGER_TOKEN register --name 'SAM laptop' | ConvertFrom-Json
$env:BETA_VISION_TOKEN = $device.token
python services/vision/bridge.py config
```

El token solo se entrega al crear el dispositivo; no guardarlo en Git ni usar el
token de gerente para la inferencia. `bridge.py` usa solo biblioteca estándar.
Para listar o revocar desde una sesión de gerente:

```powershell
python services/vision/bridge.py --token-env BETA_MANAGER_TOKEN devices
python services/vision/bridge.py --token-env BETA_MANAGER_TOKEN revoke --device $device.id
```

### 2. Conectar la calibración con Gestión

En Gestión guarda una zona para la mesa que corresponde al video. El ejemplo usa
`t2` (Mesa 2 de la beta); `demo.json` usa `mesa-1`, un ID que no existe en la beta.
Exporta una configuración nueva combinando la zona normalizada con las anotaciones
locales de cliente/mesero. **Ancho y alto deben coincidir con tus JPEG reales**;
854×480 es solo un ejemplo, no una resolución obligatoria:

```powershell
python services/vision/bridge.py export-config --template services/vision/demo.json --output services/vision/data/calibracion-beta.json --table t2 --width 854 --height 480
```

El comando crea la carpeta de salida y no sobrescribe un archivo existente.
Actualiza los puntos y cuadros de `cliente`/`mesero` para TU video: el exportador
solo adapta ID, polígono y umbral. Una calibración de otro encuadre no es válida.

Se toma el umbral de Gestión sin reducirlo en secreto. **El clip original es de
unos 5 segundos y usa umbral de 2 segundos; la beta permite un mínimo de 15.**
Con el umbral normal de 90 segundos ese clip no debe generar alertas. Para evaluar
la integración con inferencia usa un clip suficientemente largo o una configuración
de restaurante apropiada, manteniendo los FPS reales. No alterar FPS para simular
que la espera duró más. Las pruebas sintéticas de abajo validan el transporte, no
la precisión de SAM.

### 3. Ejecutar el análisis con envío

En el entorno donde ya funcionan SAM 2, sus pesos y dependencias, agrega
`--beta-api` al comando anterior. Es necesario tener `BETA_VISION_TOKEN` en ese
mismo entorno; las variables de PowerShell no se transfieren automáticamente a
otra computadora o a WSL. Usa la URL accesible desde ese entorno. El puente acepta
HTTP solo hacia loopback; para una API remota exige HTTPS.

```bash
cd ~/sam2
proyecto=/mnt/c/Users/acman/Desktop/Softtek-final
.venv/bin/python -B "$proyecto/services/vision/analizar.py" \
  --frames /ruta/a/jpeg-numerados \
  --pesos checkpoints/sam2.1_hiera_tiny.pt \
  --config "$proyecto/services/vision/data/calibracion-beta.json" \
  --beta-api http://127.0.0.1:3150
```

La mesa debe estar ocupada desde Gestión. Antes de cargar SAM, el analizador
comprueba que el token funciona, que la mesa existe y que el umbral coincide.
La salida JSON tradicional por stdout se conserva; los mensajes del puente van a
stderr. Los eventos llevan un UUID estable derivado del UUID de análisis, mesa,
cuadro y tipo. Para repetir una ejecución con los mismos eventos proporciona
**los mismos** `--analysis-id` y `--started-at` (se imprimen al iniciar).

El inicio del clip debe representar su hora de captura, por ejemplo
`--started-at 2026-12-01T06:15:00-06:00`. Si se omite, se usa el inicio de la
ejecución para un ensayo local. Un clip procesado más rápido que su duración
puede producir fechas futuras: no usar ese ensayo para actualizar un restaurante
real. Este script sigue analizando un conjunto finito de JPEG; no es captura en vivo.

### 4. Reintentar sin volver a ejecutar SAM

Cada evento se persiste primero en `services/vision/data/vision-outbox.sqlite`,
ignorado por Git y sin tokens. La cola distingue API y restaurante. Se reintenta
con el mismo ID ante problemas de conexión/5xx. Un rechazo permanente no borra el
evento ni continúa con los siguientes: revisa la causa antes de reenviar.

```powershell
python services/vision/bridge.py flush
```

Si termina el análisis con pendientes, devuelve código 2 e indica usar `flush`.
Si la API recibió el evento pero se perdió la respuesta, su recibo persistente
permite confirmar el reintento sin otra alerta. Un 202 con `applied=false` confirma
que el evento fue ignorado por antigüedad o por una operación posterior, y se
retira de la cola. No borrar una cola pendiente sin revisar qué contiene.

### Pruebas de integración sin modelos

Las pruebas normales de reglas y puente no instalan SAM ni PyTorch. Para activar
además Python → HTTP → API Node → SQLite, después de `npm ci` en la API:

```powershell
$env:VISION_BETA_INTEGRATION = '1'
python -B -m unittest discover -s services/vision -v
Remove-Item Env:VISION_BETA_INTEGRATION
cd beta
npm test
```

La integración levanta una API efímera con base en memoria y procesa observaciones
sintéticas: no modifica la BD de tu demo y no afirma haber ejecutado SAM. Las
pruebas Node verifican también permisos, revocación, deduplicación, orden de eventos,
cambios manuales y notificación WebSocket. La ejecución de SAM sobre imágenes y
la captura física quedan pendientes de validación en el equipo con el modelo.


---

## Visión en vivo (piloto)

Los módulos `capture.py`, `live.py`, `live_sam.py` y `recorder.py` implementan el productor único que alimenta el visor privado de Gestión (`POST /api/restaurants/{rid}/vision/live`), la inferencia real SAM 2.1 Tiny por ventanas acotadas y la grabación local opcional de clips MP4 sin audio. El analizador histórico de JPEG finitos (`analizar.py`) se conserva intacto.

### 1. Elección de fuente y arranque rápido

Con la API FastAPI corriendo (`npm start` o `uv run --project services python -m restaurant_backend.cli serve`) y un token de dispositivo en `$env:BETA_VISION_TOKEN`:

**Fuente de prueba (`simulacion.1`, marcada como prueba en el visor):**
```powershell
python services/vision/live.py `
  --source sample `
  --frames simulacion.1/simulacion `
  --fps 4 `
  --api http://127.0.0.1:3150 `
  --restaurant demo
```
Agrega `--no-loop` o `--max-frames 25` para una corrida finita.

**Fuente USB con Nikon D3200 + digiCamControl (Windows, solo loopback):**
1. Conecta la Nikon D3200 por cable USB de datos y abre **digiCamControl** en Windows.
2. Activa el servidor web local en digiCamControl (puerto por defecto `5513`) **únicamente en loopback** (`127.0.0.1`). `capture.py` rechaza cualquier URL fuera de `127.0.0.1`/`localhost`/`::1`.
3. Abre **Live View** en digiCamControl y verifica en el equipo de captura que `http://127.0.0.1:5513/liveview.jpg` entrega cuadros cambiantes.
4. Ejecuta el productor:
```powershell
python services/vision/live.py `
  --source usb `
  --digicam-url http://127.0.0.1:5513/liveview.jpg `
  --stale-after 4.0 `
  --fps 4 `
  --api http://127.0.0.1:3150 `
  --restaurant demo
```
- **Desconexión USB / salida de Live View / último JPEG repetido:** `DigiCamControlSource` compara el SHA-256 de cada JPEG recibido y, si se proporciona `--digicam-status-url`, verifica el estado de Live View. Si digiCamControl sigue devolviendo el último JPEG congelado o responde HTTP 404/503/sin conexión, el productor **no fecha ni publica el cuadro como nuevo**, aplica espera exponencial acotada (`0.25 s` → `5.0 s`) y el visor pasa a `offline` al vencer el TTL de 5 s.
- **Reactivar Live View en la Nikon D3200:** Nikon apaga Live View automáticamente tras su temporizador interno o al desconectarse el USB. Para reactivarlo, reconecta el cable si fue desconexión física y pulsa el botón **Live View (Lv)** en digiCamControl (o en la cámara); el productor retomará el envío automáticamente en cuanto detecte un JPEG nuevo.
- **Productor Windows → SAM en WSL:** en Windows con WSL2 (modo mirrored o host IP), el productor en Windows puede publicar directo a `http://127.0.0.1:3150`, o ejecutarse desde WSL apuntando al FastAPI local.

### 2. Calibración de mesas, personas y entrada de nuevas personas (SAM 2.1 Tiny)

`live_sam.py` ejecuta **SAM 2.1 Hiera Tiny** en ventanas finitas (`--sam-window`, por defecto `8` cuadros) con memoria y disco acotados (`TemporaryDirectory` por ventana):
- **Mesas fijas (`kind: "table"`, `fixed: true`):** se inicializan con puntos/cajas explícitos o automáticamente desde el polígono `zona` calibrado en Gestión (`bridge.py export-config`). Al ser fijas, se reinicializan en cada ventana sin deriva.
- **Personas (`kind: "person"`):** se propagan dentro de la ventana y se reinicializan al abrir la ventana siguiente usando la bounding box y centroide de su última máscara válida.
- **Cómo añadir una persona que entra después de arrancar:**
  1. En clips de prueba: indica `"enter_frame": <número_de_cuadro>` en el JSON de semillas (`--sam-seeds`).
  2. En vivo sin detener el productor: edita el archivo JSON pasado en `--sam-seeds` agregando una nueva entrada bajo `"people"` con un `id` nuevo y sus `"points"` o `"box"`. `WindowedSamEngine` detecta el cambio de `mtime` al abrir la siguiente ventana y siembra la nueva persona automáticamente.
- **Degradación segura:** si SAM falla, faltan pesos o se produce un error, el productor omite `annotatedJpeg` y envía `analysisStatus: "degraded"` para conservar la vista original sin anotaciones y nunca mezclar máscaras de otro cuadro.

Ejemplo real en WSL (SAM 2.1 Tiny + clip MP4 local en `/tmp`, fuera de Git):
```bash
cd ~/sam2
proyecto=/mnt/c/Users/admon/Desktop/Softtek
OMP_NUM_THREADS=4 MKL_NUM_THREADS=4 .venv/bin/python -B "$proyecto/services/vision/live.py" \
  --source sample \
  --frames "$proyecto/simulacion.1/simulacion" \
  --no-loop --max-frames 16 --fps 4 \
  --sam-pesos checkpoints/sam2.1_hiera_tiny.pt \
  --sam-seeds "$proyecto/services/vision/demo.json" \
  --sam-window 8 \
  --record --record-dir /tmp --record-name softtek-live-pilot.mp4 --record-max-sec 300
```

### 3. Grabación local de clips de prueba

- **Apagada por defecto:** solo se activa pasando explícitamente `--record`.
- **Sin audio (`-an`), formato MP4 (`libx264`, `yuv420p`, `+faststart`)** y guardado fuera de Git (`services/vision/data/clips/` por defecto, ignorado en `.gitignore`).
- **Límites documentados:** `--record-max-sec` (default `60 s`) y `--record-max-mb` (default `25 MB` de cuadros acumulados). Al detener (`Ctrl+C`, fin de `--max-frames` o límite alcanzado), exporta y verifica con `ffprobe`/`ffmpeg` que el MP4 es reproducible (`verified_playable: true`).

### 4. Métricas observadas (2026-12-02)

| Parámetro | Valor medido |
|---|---|
| Equipo | Intel Core i5-10210U @ 1.60 GHz, 15.8 GiB RAM, Windows 11 + Ubuntu WSL2 |
| Modelo / dispositivo | SAM 2.1 Hiera Tiny (`sam2.1_hiera_tiny.pt`), `device="cpu"` (`OMP_NUM_THREADS=4`) |
| Captura + publicación HTTP (`sample`, sin SAM) | **4.0 FPS** efectivos hacia FastAPI `/vision/live` (`200 OK`, JPEG ~95 KB) |
| Inferencia real SAM 2.1 por ventanas (`window=8`, 16 cuadros, 1 mesa + 2 personas, 2.ª persona entra en cuadro 13) | **0.066 FPS** promedio (**15 059 ms/cuadro**; Ventana 1 con 2 objetos: ~10.6 s/cuadro; Ventana 2 con 3 objetos: ~15.1 s/cuadro; 16/16 `ready`, 0 `degraded`) |
| Clip MP4 local (`--record`, 16 cuadros, sin audio) | `/tmp/softtek-live-pilot.mp4` — **525 995 bytes**, `verified_playable: true` |
| Validación física Nikon D3200 por USB | **Pendiente** hasta disponer del cable USB de datos (lógica probada contra servidor HTTP local simulado en `test_live.py`) |

---

## Mesas en vivo: conteo, ocupación y alerta de mesa desatendida

`live.py --mesas` detecta solo, sin marcar puntos a mano, a las personas y las mesas del salón. Decide qué mesas están ocupadas y avisa a meseros y gerencia cuando una mesa ocupada pasa el umbral del restaurante sin que llegue nadie del staff. El umbral se configura en Gestión; para 15 min usa `900` s.

| Pieza | Archivo | Qué hace |
|---|---|---|
| Mesas | `detectores.py` | **Detectron2** (Meta FAIR, Mask R-CNN R50-FPN COCO) encuentra `dining table` al calibrar. **SAM 2.1 Tiny** (Meta, opcional) afina las máscaras con las cajas como indicaciones. |
| Personas y postura | `detectores.py` | **RTMO-s** (OpenMMLab, Apache-2.0) en **OpenCV DNN**: personas y sus 17 puntos COCO en una pasada (`--personas rtmo --rtmo-pesos .../end2end.onnx`; `auto`, el valor por defecto, lo usa si hay pesos). `--personas pose` vuelve a **Keypoint R-CNN** de Meta y `--personas caja` a Mask R-CNN sin puntos. Se descartan las personas falsas: cajas de menos del 8 % del alto del cuadro, detecciones sin hombros ni caderas visibles (una cara impresa en una camisa, un cartel) y personas metidas casi por completo dentro de otra más grande. |
| Staff o cliente | `roles.py` | Con **uniforme** calibrado, solo quien lo lleva cuenta como staff. Sin uniforme decide la **postura real**: si la rodilla cae muy por debajo de la cadera (muslo vertical) la persona está de pie y cuenta como staff; si el muslo queda horizontal está sentada y es cliente. Si la postura no es clara, cuenta como cliente, para no reiniciar el temporizador por error. Sin puntos del cuerpo se usa la forma de la caja frente a la mesa. |
| Ocupación y temporizador | `ocupacion.py` | Cuenta clientes y staff por zona de mesa de Gestión. La mesa se ocupa tras 10 s con clientes y se libera tras 60 s vacía, para que no parpadee. El temporizador se reinicia cuando aparece staff en la zona. Al llegar al umbral abre la alerta; la cierra la llegada del staff o la salida de los clientes. |
| Envío | `mesas_vivo.py` | Cada `--mesas-cada` s (30 por defecto) analiza el cuadro más reciente en otro hilo, sin frenar el video. Manda eventos a `/vision/ingest` por la cola persistente y el conteo con la imagen anotada a `/vision/tables-state`. |

En la API, la fuente `sam2-live`:
- abre la visita de una mesa libre que la cámara ve ocupada (`table_occupied`), pero nunca la libera: eso sigue siendo al cobrar;
- nunca bloquea la cola: un evento que no aplica (mesa libre, umbral distinto, alerta ya abierta) responde `applied: false` con su motivo.

La alerta usa el flujo que ya existía: la mesa pasa a "esperando" y se notifica por WebSocket. En Gestión, la pestaña **Alertas** (meseros y gerencia) y **Visión y zonas** muestran el panel "Mesas según la cámara" con el conteo, el estado de cada mesa y la imagen analizada. Con "Activar sonido" el navegador además pide permiso para mostrar un aviso del sistema, por ejemplo "Mesa t2 lleva 15 min sin atención".

### Qué modelo usa cada función

Regla: siempre queda al menos un modelo de Meta en el flujo, y donde la diferencia con otro modelo es pequeña se usa el de Meta. OpenCV captura y prepara los cuadros y, con su módulo DNN, ejecuta modelos ONNX sin PyTorch.

| Función | Modelo elegido | Por qué |
|---|---|---|
| Calibrar mesas (una vez) | Mask R-CNN (Meta) | Corre una sola vez y su tiempo (unos 17 s) no importa. RTMO no detecta mesas. |
| Afinar máscaras (opcional) | SAM 2.1 Tiny (Meta) | No hace falta una alternativa y sigue siendo opcional. |
| Personas y postura en cada análisis | RTMO-s en OpenCV DNN | Es 14 veces más rápido y acierta más posturas (detalle abajo). La diferencia es grande. |

Comparación medida el 7 de diciembre de 2026 en la laptop de la demo (Intel Core i3-1115G4, 4 hilos, sin GPU), con los 25 cuadros de `simulacion.1` (848×478) y una foto de la webcam (640×480). Cada modelo corrió en su propio proceso, después de un cuadro de calentamiento.

| | Keypoint R-CNN (Meta) | RTMO-s (OpenCV DNN) |
|---|---|---|
| Tiempo por cuadro (media / mediana) | 5 720 / 4 935 ms | 399 / 396 ms |
| Personas detectadas | 99 | 89 |
| Coinciden entre modelos (IoU ≥ 0.5) | 88 | 88 |
| IoU medio de las coincidencias | 0.857 | 0.857 |

Los dos modelos dan la misma postura en 62 de las 88 personas que coinciden (70 %). Las 11 personas que solo encuentra Keypoint R-CNN son sobre todo gente cortada por el borde del cuadro, que no cuenta para ninguna mesa. Revisamos a mano 9 personas en 3 cuadros (los cuadros 15 y 22 y la foto de la webcam). RTMO acertó la postura de 6 y Keypoint R-CNN la de 1. Keypoint R-CNN además marcó como "sentada" una cara muy cerca de la cámara y como "de pie" a un cliente sentado. Como cada análisis tarda 0.4 s, `--mesas-cada 5` es viable y la ocupación se actualiza casi en tiempo real.

Los pesos de RTMO-s (39 MB, Apache-2.0) se guardan fuera de Git:

```powershell
$d = "C:\Users\<usuario>\sam2\checkpoints\rtmo"; New-Item -ItemType Directory -Force $d | Out-Null
Invoke-WebRequest https://download.openmmlab.com/mmpose/v1/projects/rtmo/onnx_sdk/rtmo-s_8xb32-600e_body7-640x640-dac2bf74_20231211.zip -OutFile "$d\rtmo-s.zip"
Expand-Archive "$d\rtmo-s.zip" -DestinationPath $d
```

Límite conocido: OpenCV 5.1 cierra el proceso si se reutiliza la misma red cuando cambia el número de detecciones de su NMS interno. Por eso `RtmoPersonDetector` carga la red en cada análisis, lo que cuesta unos 0.16 s ya incluidos en la medición.

Corrección incluida: la tercera columna de los puntos de Keypoint R-CNN es un logit del mapa de calor, no una probabilidad. Antes se cortaba en 0.3 y se descartaban casi todas las personas (quedaban 3 de 99 en la misma prueba). Ahora se usa el corte de visibilidad de Detectron2, 0.05.

### 1. Instalar Detectron2 en el entorno de SAM 2 (WSL, CPU)

Atajo: desde la raíz del repo en WSL, `bash services/vision/instalar_mesas.sh ~/sam2` instala todo, descarga los pesos, corre las pruebas y mide un análisis. Los pasos manuales equivalentes son:

```bash
cd ~/sam2
sudo apt-get install -y build-essential python3-dev
.venv/bin/pip install --no-build-isolation 'git+https://github.com/facebookresearch/detectron2.git'
.venv/bin/python -c "import detectron2, sam2; print('ok')"
```

La primera ejecución descarga los pesos del model zoo de Meta (`dl.fbaipublicfiles.com`) a `~/.torch/iopath_cache`: Mask R-CNN para calibrar mesas (unos 170 MB) y Keypoint R-CNN para personas. Sin internet, pásalos con `--detectron-pesos /ruta/model_final_f10217.pkl` y `--keypoints-pesos /ruta/model_final_a6e10b.pkl`; `instalar_mesas.sh` ya los descarga en `checkpoints/`.

### 1b. Windows sin WSL (probado en la laptop de la demo)

También funciona directo en Windows con Visual Studio 2022 Build Tools (C++), que se necesitan para compilar Detectron2. Está probado con PyTorch 2.15 CPU, Detectron2 0.6 y SAM 2.1 sin CUDA, instalados en `C:\Users\<usuario>\sam2\.venv`. Instala `setuptools<81`, porque Detectron2 aún usa `pkg_resources`. pip avisa de un conflicto de `iopath` entre Detectron2 y SAM 2, pero las dos librerías funcionan. Las mismas opciones sirven en PowerShell:

```powershell
cd C:\Users\<usuario>\sam2
$py = ".venv\Scripts\python.exe"; $repo = "C:\ruta\a\Softtek-final"
& $py -B "$repo\services\vision\mesas_vivo.py" calibrar --imagen salon.jpg --salida mesas.jpg `
  --detectron-pesos checkpoints\model_final_f10217.pkl
```

Medido el 7 de diciembre de 2026 en un Intel Core i3-1115G4 (4 hilos, 7.6 GB, sin GPU) con un cuadro de 848×478: **10.9 s** solo con Detectron2 y **16.0 s** con Detectron2 + SAM 2.1. Por eso `--mesas-cada 30` deja margen y el video no se frena.

### 2. Calibrar las mesas una sola vez

**Desde Gestión (lo normal):** con `live.py --mesas` corriendo, abre **Gestión > Visión y zonas > Calibrar la cámara** y sigue los tres pasos: 1) **Tomar foto de referencia** guarda el cuadro en vivo de ese momento (puedes repetirla); 2) elige cada mesa y marca su zona con clics sobre esa foto; 3) **Iniciar análisis**. `live.py` arranca en pausa y lee `/vision/config` en cada ciclo (`analysisActive` y las zonas), así que iniciar, pausar o cambiar zonas no requiere reiniciarlo. Con el análisis activo, el botón **Máscaras** del visor en vivo muestra el último cuadro analizado.

**Propuesta automática (opcional, por línea de comandos):** toma un JPEG del salón desde la posición fija de la cámara (por ejemplo, guarda `http://127.0.0.1:5513/liveview.jpg`). Detectron2 detecta las mesas y propone una zona por mesa: su caja ampliada un 15 % a los lados y un 25 % arriba y abajo para incluir sillas y comensales. Si se le escapa una mesa, baja `--umbral-mesa` (por defecto 0.3). Se descartan las "mesas" que ocupan más del 20 % del cuadro (`--mesa-max`) y las que contienen casi por completo a otra; la salida JSON incluye la caja, el score y la fracción del cuadro de cada mesa.

```bash
proyecto=/mnt/c/Users/acman/Desktop/Softtek-final
.venv/bin/python -B "$proyecto/services/vision/mesas_vivo.py" calibrar \
  --imagen /tmp/salon.jpg --salida /tmp/salon-mesas.jpg
# Si la propuesta se ve bien, guárdala en Gestión con una sesión de gerente:
BETA_MANAGER_TOKEN=... .venv/bin/python -B "$proyecto/services/vision/mesas_vivo.py" calibrar \
  --imagen /tmp/salon.jpg --aplicar
```

Las zonas se asignan en orden de lectura (arriba-abajo, izquierda-derecha) a las mesas activas ordenadas por nombre. Revisa y corrige cada zona en **Gestión > Visión y zonas**. Si se detectan más mesas de las que hay en Gestión, crea las faltantes y vuelve a aplicar.

### 3. (Opcional) Calibrar el uniforme

Con una foto en la que se vea a alguien del staff:

```bash
.venv/bin/python -B "$proyecto/services/vision/mesas_vivo.py" uniforme --imagen /tmp/staff.jpg
# Si hay varias personas, indica la caja del staff: --caja X1 Y1 X2 Y2
```

Se guarda en `services/vision/data/mesas.json`, fuera de Git. En ese archivo también puedes ajustar `occupy_after_sec`, `free_after_sec` y, dentro de `roles`, `standing_aspect` y `standing_table_ratio`.

### 4. Probar un cuadro y medir el tiempo

```bash
BETA_VISION_TOKEN=... .venv/bin/python -B "$proyecto/services/vision/mesas_vivo.py" probar \
  --imagen /tmp/salon.jpg --salida /tmp/salon-analizado.jpg \
  --sam-pesos checkpoints/sam2.1_hiera_tiny.pt
```

La salida JSON incluye `ms` (tiempo de detección más afinado), cada persona con su rol y motivo, y el conteo. Sin `--sam-pesos` se usan las máscaras de Mask R-CNN.

### 5. Ejecutar en vivo

```bash
BETA_VISION_TOKEN=... OMP_NUM_THREADS=4 .venv/bin/python -B "$proyecto/services/vision/live.py" \
  --source usb --digicam-url http://127.0.0.1:5513/liveview.jpg \
  --api http://127.0.0.1:3150 --restaurant demo \
  --mesas --mesas-cada 5 --personas rtmo --rtmo-pesos checkpoints/rtmo/end2end.onnx
```

Con la fuente de prueba usa `--source sample --frames ...`. Para ensayar la alerta sin esperar 15 min, baja temporalmente el umbral en Gestión (mínimo 15 s) y vuelve a `900` para la demo real. El umbral se lee al arrancar.

### 6. Ensayar la alerta sin cámara ni persona

`simular_alerta.py` recorre la misma ruta que `live.py --mesas` después de la detección (roles por postura, zona de Gestión, temporizador, cola persistente, `/vision/ingest` y `/vision/tables-state`) con un guion fijo en la primera mesa que tenga zona: llega un cliente y se sienta, la mesa se ocupa, pasa el umbral y salta la alerta, y llega un mesero de pie y la cierra. No necesita numpy, Detectron2 ni cámara.

```bash
# Umbral corto en Gestión (por ejemplo 15 s) y la mesa libre.
BETA_VISION_TOKEN=... python services/vision/simular_alerta.py --api http://127.0.0.1:3150 --restaurant demo --tiempo-real
```

Con `--tiempo-real` se ve en Gestión cómo la mesa pasa a ocupada, luego a "esperando" con el aviso, y vuelve a ocupada. Sin esa opción corre en un segundo con horas pasadas. La misma ruta corre en CI en `services/tests/test_vision_alert_e2e.py`, contra la API real levantada en un puerto local.

**Límites conocidos:** el análisis cada 30-60 s no sigue identidades entre cuadros. Sin uniforme, un cliente de pie junto a su mesa (llegando o yéndose) cuenta como staff y reinicia el temporizador; calibrar el uniforme lo evita. Si la cámara no ve las piernas, la postura queda "sentada" o dudosa y la persona cuenta como cliente. Mask R-CNN detecta mejor desde una vista elevada en diagonal que desde arriba. Aún no hay tiempos medidos en la laptop de la demo: mídelos con `probar` (paso 4).

Pruebas sin modelos: `python -B -m unittest test_ocupacion test_mesas_vivo -v` desde `services/vision` (las de `test_mesas_vivo` se omiten si no hay numpy y Pillow).

---

## Cámaras y grabaciones (tipo videovigilancia)

`live.py` funciona con cualquier fuente y el resto no cambia: video en vivo en Gestión, análisis de mesas y alertas. Pasar de la webcam a la Nikon o a una cámara IP es cambiar `--source`, sin tocar código.

| `--source` | Cámara | Opciones |
|---|---|---|
| `webcam` | Webcam USB o integrada (OpenCV) | `--camara 0` (1, 2... si hay varias) |
| `rtsp` | Cámara IP de seguridad | URL `rtsp://usuario:clave@ip/stream` en la variable `CAMARA_RTSP` (`--rtsp-env`); nunca se imprime ni se publica |
| `usb` | Nikon D3200 por digiCamControl | `--digicam-url` |
| `sample` | Fotos de prueba | `--frames` |

Con `--grabar`, `live.py` graba continuamente en bloques MP4 de 60 s (`--grabar-bloque`) y los sube a la API. En Gestión, **Visión y zonas > Grabaciones** los lista por día, con reproductor y descarga, y solo los ve gerencia. La API borra sola lo que pasa la retención: `RECORDINGS_RETENTION_HOURS`, 24 por defecto, y `RECORDINGS_MAX_GB`, 5 por defecto, en `services/.env`. Los bloques se guardan en `services/data/recordings/`, fuera de Git. Si la API no responde, los bloques esperan en `services/vision/data/grabaciones/pendientes/` y se reintentan. Con `--grabar-local` se conserva una copia en la laptop.

Requiere FFmpeg: el del PATH o `pip install imageio-ffmpeg`.

**Teléfono como cámara:** se usa con [Iriun Webcam](https://iriun.com/) (app en el teléfono y cliente en Windows), que lo presenta como una webcam más: `--source webcam --camara 2` (el índice depende de cuántas cámaras haya; prueba 1, 2...). Si el teléfono se desconecta o se bloquea, `capture.py` reabre la cámara solo, con espera exponencial, y el visor vuelve a mostrar señal al reconectar. DroidCam no funcionó con un moto g52: imagen rayada y sin controlador de webcam en Windows.

Ejemplo en Windows con la webcam de la laptop, video en vivo, grabación y mesas:

```powershell
$env:BETA_VISION_TOKEN = "<token del dispositivo>"
C:\Users\<usuario>\sam2\.venv\Scripts\python.exe -B services\vision\live.py `
  --source webcam --camara 0 --fps 4 `
  --api http://127.0.0.1:3150 --restaurant demo `
  --grabar `
  --mesas --mesas-cada 5 --personas rtmo --rtmo-pesos C:\Users\<usuario>\sam2\checkpoints\rtmo\end2end.onnx `
  --detectron-pesos C:\Users\<usuario>\sam2\checkpoints\model_final_f10217.pkl
```

Aviso de privacidad: grabar a clientes y personal exige un aviso visible de videovigilancia y respetar la retención declarada.
