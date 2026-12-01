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
