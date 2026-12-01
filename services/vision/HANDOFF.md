# Continuidad — integración de visión, 2026-12-01

## Base y alcance

Se parte de `integracion/demo-unificada`, commit `974405b`, que reúne la beta
Node/SQLite/Vite, la web Next.js de `apps/publica` y el analizador SAM anotado.
El desarrollo de este avance está en `codex/feat-vision-integration`.

Se cierra una frontera que faltaba: los eventos del analizador Python ahora pueden
llegar a la API beta, cambiar la alerta/mesa y notificar al WebSocket que ya usa la
PWA. No se reescriben ni se modifican las aplicaciones frontend. No se instala el
runtime pesado de IA en este equipo.

## Implementado

- Migración SQLite v4 aditiva: dispositivos, recibos y último estado de visión.
  Claves foráneas compuestas impiden cruces entre restaurantes en las tablas nuevas.
- Aprovisionamiento/revocación de dispositivos por gerente y administrador.
  Tokens aleatorios de 256 bits; la BD conserva únicamente su hash.
- Configuración restringida: umbral, mesas activas y zonas normalizadas, sin
  credenciales ni URL de la cámara.
- Ingesta estricta de apertura/cierre, deduplicación persistente, protección contra
  eventos atrasados y prioridad de operaciones del personal. No libera mesas por
  desaparición visual ni ejecuta cobros.
- `bridge.py`: cliente sin dependencias externas, exportación de calibración,
  cola SQLite sin secretos y reintentos con IDs estables.
- `analizar.py --beta-api`: valida token/mesa/umbral antes de cargar SAM;
  conserva stdout JSON y el modo local anterior.
- Contrato beta aditivo y pruebas; guía operativa en `services/vision/README.md`.

## Evidencia y límites

Pruebas ejecutadas con Node 24 y Python 3.13, incluidas API HTTP real y SQLite
en memoria/archivos temporales. No requieren cámaras, PyTorch, SAM ni pesos.
Ver comandos en el README. La prueba Python de integración usa observaciones
sintéticas; demuestra transporte y reglas, no precisión de inferencia.

Resultado de esta entrega: 58 pruebas pasando (22 API beta, 18 Python con la
integración activada y 18 de contratos). No se ejecutaron pruebas de navegador ni
inferencia real, y no se modificaron bases operativas existentes.

El clip existente dura unos 5 segundos a 5 FPS y su umbral local es 2 segundos.
La beta tiene umbral mínimo de 15 y valor inicial 90. Exportar la configuración
conserva el umbral real: ese clip corto no debe producir alertas en la beta.
La inferencia debe validarse con un clip largo y anotaciones adecuadas.

La ingesta no convierte esta demo en un sistema de cámaras en vivo. El SAM actual
procesa JPEG finitos y usa puntos manuales para distinguir cliente/mesero.
Ni DINO ni identificación automática de roles han sido implementados en este avance.

## Siguiente trabajo recomendado

1. En el equipo con SAM: ejecutar primero el analizador local con el clip conocido,
   después validar el puente con un clip suficientemente largo y la zona de Gestión.
   Registrar hardware, versiones, tiempo por cuadro y errores observados.
2. Implementar captura local de webcam/capturadora/RTSP como feature aparte, con
   reconexión y manejo de pérdida de imagen; no inferir “mesa libre” por fallo de cámara.
3. Definir detección/identificación de personal antes de prometer atención automática.
4. Unificar por separado la API completa: la beta usa `/api/...`, IDs cortos y
   sesiones; `contracts/openapi.yaml` usa `/api/v1/...`, UUID y JWT.
   La web Next.js de `apps/publica` todavía conserva sus servicios mock; no queda
   conectada por integrar solo esta rama. La web Vite de `beta/apps/publica` sí usa
   la API beta existente.
5. Planear migración de datos a PostgreSQL/Neon y FastAPI desde los flujos ya
   verificados, sin mezclarla con la conexión del dispositivo.

Retención: los recibos de ingesta beta se conservan para garantizar deduplicación.
Definir ventana de reintento/retención antes de purgarlos; no borrar una cola
pendiente ni versionar bases locales, tokens, pesos o videos.
