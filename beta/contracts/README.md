# Contratos de la plataforma

Esta carpeta es la frontera estable entre las aplicaciones y los servicios nuevos.

- `openapi.yaml`: contrato HTTP de la beta.
- `events.schema.json`: eventos producidos por el servicio de visión.

La implementación beta de `services/api` usa Node y SQLite para poder ejecutarse en el entorno actual sin instalar Python ni Docker. Las rutas y modelos se conservarán al migrar el servicio a FastAPI y PostgreSQL/Neon. `openapi.yaml` utiliza sintaxis JSON, válida en YAML 1.2, y también se sirve en `/openapi.json`.

Las sesiones se envían como `Authorization: Bearer <token>`. El ámbito del restaurante proviene de la sesión y se valida contra la ruta; los clientes no tienen acceso al área operativa.

El WebSocket `/ws` recibe como primer mensaje `{ "token": "...", "restaurantId": "..." }`. Responde `connected` y emite `changed` con `entity`, `restaurantId` y `at` para invalidar las consultas de esa sesión. No distribuye datos de otros restaurantes ni permite acciones de negocio mediante el socket.

## Puente SAM 2 — 2026-12-01

`vision-ingest.schema.json` define la entrada estricta del adaptador Python real.
El esquema anterior `events.schema.json` continúa siendo la entrada de la
simulación guiada y no se reemplaza silenciosamente.

| Ruta bajo `/api/restaurants/{restaurantId}/vision` | Credencial | Resultado |
|---|---|---|
| `GET /devices` | Sesión gerente/plataforma | Dispositivos sin hashes ni tokens |
| `POST /devices` | Sesión gerente/plataforma | 201, dispositivo y token una sola vez |
| `DELETE /devices/{deviceId}` | Sesión gerente/plataforma | Revocación inmediata, idempotente |
| `GET /config` | Token de dispositivo | Mesas activas, zonas normalizadas y umbral |
| `POST /ingest` | Token de dispositivo | 202, recibo de evento aplicado/ignorado/duplicado |

El token de dispositivo tiene 256 bits aleatorios, se guarda como SHA-256 y solo
autoriza configuración/ingesta de su restaurante. No permite login, pedidos,
publicación, acceso a clientes ni aprovisionar otros dispositivos.
La configuración no expone URLs ni credenciales de cámaras. Reemplazar un token
requiere registrar otro dispositivo y revocar el anterior.

Cada evento lleva `eventId` UUID estable, `analysisId` UUID de ejecución, mesa,
fecha con zona, tipo `table_unattended` o `table_attended`, fuente
`sam2-annotated-video` y metadatos cerrados. No admite imágenes, video ni campos
extra. `inference=true` describe lo que declara el adaptador, no es una prueba
criptográfica de que se ejecutó SAM. Solo aprovisionar dispositivos confiables.

La ingesta aplica en una transacción SQLite y guarda un recibo persistente por
restaurante/evento. Mismo ID y contenido semántico desde el mismo dispositivo
devuelve `duplicate=true`; otro contenido o dispositivo, 409. No se repite la
notificación WebSocket en un reintento. La beta retiene recibos hasta que se borre
la BD: no limpiar recibos aislados sin definir primero la ventana de reintentos.

`applied=false` es una confirmación final, no una solicitud de reintento:

- `stale`: fecha igual o anterior al último evento aplicado a esa mesa o a su
  última ocupación/atención operativa.
- `no_matching_alert`: cierre sin apertura del mismo análisis/dispositivo.
- `operational_change`: el personal ya resolvió la alerta con una operación.

Una alerta requiere mesa ocupada y duración igual o superior al umbral actual;
calcula `warning` al umbral y `critical` al doble. Apertura con otra alerta activa,
mesa libre o ID conflictivo devuelve 409. No se ocupa automáticamente una mesa.
La marca visual beta `waiting` conserva el estado anterior para restaurarlo al
cerrar. Una mesa que se observa vacía no se libera ni cobra automáticamente.
Una visita de mesero sí actualiza el momento de atención. Pedidos, cobros y cambios
operativos posteriores tienen prioridad. No se permite que otra ejecución o
dispositivo cierre la alerta activa.

El reloj del adaptador debe estar sincronizado; no se aceptan eventos más de
5 minutos en el futuro. Los clips usan el inicio explícito de la grabación más
`frameIndex/fps`, no el momento de envío. La reproducción de un clip para ensayo
no debe confundirse con observación en vivo de un restaurante real.

Este puente usa los IDs cortos y las rutas de la beta (`demo`, `t2`, `/api/...`).
El contrato final de la raíz usa UUID y `/api/v1/...`; la equivalencia y migración
de TODAS las rutas sigue pendiente. La guía ejecutable está en
[`../../services/vision/README.md`](../../services/vision/README.md).
