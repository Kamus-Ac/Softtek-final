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
