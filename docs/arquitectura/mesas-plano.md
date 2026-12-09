# Módulo Mesas y Plano

Decisión de Brandon, 2026-12-02: implementar Backend necesario para Gestión, aislándolo para reducir conflictos. Este contrato se define bajo esa autorización; no se atribuye una revisión o aprobación a otros compañeros.

## Límites

Backend nuevo en `services/src/restaurant_backend/modules/floor/`: schemas, modelos, servicio y router propios. Pruebas `services/tests/test_floor_*.py` y migración nueva con revisión identificable. Frontend en `apps/gestion/src/features/floor/`. No crear otro servidor, otra base ni duplicar autenticación.

Se registrará un router en FastAPI. Los únicos cambios compartidos adicionales serán los guardas de disponibilidad en pedidos/reservas, necesarios para impedir ocupar mesas bloqueadas o en limpieza. No modificar procesamiento de cámaras, sus credenciales ni el proyecto Público. Conservar API existente.

## Contrato v1

Los DTO de entrada ejecutables están en modules/floor/schemas.py y los tipos del consumidor en features/floor/types.ts.

- GET/PUT `/api/restaurants/{rid}/floor-layout`: lectura por personal autorizado; escritura gerente/admin. `schemaVersion: 1`, `units: "m"`, áreas y colocaciones. El PUT incluye `expectedRevision`. Cada guardado incrementa revision; devolver 409 si alguien guardó antes, sin sobrescribir. Plano inexistente: revision 0, areas vacías y updatedAt null, nunca una distribución reconstruida ficticia.
- GET `/api/restaurants/{rid}/floor-state`: `serverNow` UTC y mesas con estado operativo, capacidad, disponibilidad, asignación, visita activa y `activeOrders` (cantidad de pedidos no pagados/cancelados). No contiene precios internos; de las reservas solo expone `upcomingReservation` (ver abajo), sin correo ni token.
- PATCH `/api/restaurants/{rid}/floor-visits/{visitId}`: personal de servicio registra guestCount manual, incluido null para desconocido y cero solo cuando se declara explícitamente; no exceder capacidad. Nunca inferirlo de seats ni de una simulación de visión.
- PATCH `/api/restaurants/{rid}/floor-tables/{tableId}/control`: disponibilidad ready/cleaning/blocked, motivo y asignación de mesero. expectedRevision obligatorio; asignación solo gerente/admin y usuario activo de ese restaurante con rol mesero. Limpieza/bloqueo requiere mesa libre, sin visita ni pedidos activos. Motivo requerido cuando no está lista.

Estado G02-T06: todas las rutas descritas del módulo están implementadas y comprobadas en SQLite. El frontend permite plano 2D/3D, edición, visitas y controles; ambas vistas consumen la misma distribución persistida.

El visor usa Three.js 0.187.0 dentro de un adaptador React, sin añadir otro reconciliador. Se carga con next/dynamic y ssr false; libera geometrías, materiales y texturas al limpiar el efecto, y el contexto al retirar definitivamente el canvas. Cámara ortográfica en 2D y perspectiva con OrbitControls en 3D. Redibuja por cambios, controles, tamaño y el reloj de un segundo; no mantiene un bucle de animación permanente. Ante falta/pérdida de WebGL 2, conserva la lista accesible. Referencias: [cámara ortográfica](https://threejs.org/docs/pages/OrthographicCamera.html), [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [OrbitControls](https://threejs.org/docs/pages/OrbitControls.html) y guía de carga diferida de la versión Next instalada.

El diorama de diciembre 2026 agrupa mobiliario y figuras mediante InstancedMesh: mesas con tablero y pedestal, sillas y comensales sentados (cuerpo, cabeza y cabello). Representan únicamente el conteo declarado de la visita: máximo ocho figuras y sillas por mesa, con conteo completo en la ficha/globo. Desconocido no genera figuras ni significa cero. El marco no representa paredes medidas; el piso se genera con CanvasTexture nativo, sin recursos externos. Etiquetas compactas con color sRGB, sin tone mapping; se ocultan solapamientos y un selector destaca un solo globo con estado, tiempo y pedidos. Hay un detalle equivalente en HTML. No hay seguimiento de personas ni inferencia automática de geometría.

La cámara inicial ajusta las esquinas proyectadas del área según el aspecto del visor. La iluminación usa sombras estáticas de 1024 px y ACES; actualizar un contador no recalcula sombras. Las instancias, sombras, geometrías, materiales y texturas se liberan al cerrar/reconstruir la escena. Referencias: [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) y [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html).

Órbita por arrastre, zoom/movimiento con dos dedos y botones de zoom/centrado; sin giro automático ni inercia, también con reducción de movimiento. La lista mantiene navegación por teclado y acceso a las mismas fichas. El render limita la resolución a DPR 1.5; el ensayo sintético de 100 mesas y 200 figuras exige menos de 350 draw calls. Es un presupuesto de regresión en navegador automatizado, no una medición de FPS o certificación de un dispositivo físico.

## Geometría y operación

### Ampliación visual G-UX03B

El renderer representa estados por lugar únicamente desde `activeVisit.visual`, compartiendo posición/rotación de asiento con el diorama. No distribuye productos entre personas ni deduce sentimientos. `service-props.ts` agrupa platos/comida/brazos mediante instancias; los pictogramas se dibujan en canvas. Un pedido ready no crea un plato servido.

`service-badges.ts` distribuye globos en coordenadas de pantalla, reserva el detalle seleccionado, oculta los que no caben y conecta los desplazados con su mesa. El mismo orden de `serviceQueue` marca la primera sugerencia. Los iconos visibles ganan selección frente al mobiliario; los ocultos no interceptan clics. La ficha/lista mantiene acceso a todas las mesas.

El ciclo de animación está limitado a 24 actualizaciones/s y se cancela al desmontar/perder contexto, por pausa manual, reducción de movimiento, intersección no visible, pestaña oculta o datos vencidos. No hay órbita automática. Las sombras permanecen estáticas. Las líneas, sprites y recursos GPU se liberan junto con la escena. El presupuesto de regresión previo no se aumenta.

Unidades en metros: x/z indican centro, rotación en grados [0,360), ancho/fondo y forma rectangle/round. El eje vertical de Three.js es y. La forma redonda exige ancho=fondo. Validar límites después de rotar, IDs únicos y pertenencia al restaurante. Máximo ocho áreas y 200 mesas. La capacidad sigue siendo propiedad del catálogo, no se duplica en el JSON geométrico; se edita con la API de mesas existente.

Guardar/cambiar de vista no ocupa, cobra ni libera mesas. Una mesa puede existir sin colocación; debe seguir accesible en la lista. No se generará una distribución que se presente como medida por cámara. La calibración cámara–plano es un trabajo posterior de Visión.

La visita activa se identifica por el registro SQL abierto, con openedAt/firstServiceAt. Usar fechas UTC del servidor y compensación de reloj para contadores; desconocido se muestra como tal. Declaración manual y reserva son procedencias distintas. Los comensales de demostración de VisionState no se reutilizan como un conteo real.

La integración actual permite declaración manual de comensales. El origen reservation está reservado para la futura conexión del dato declarado de la reserva, no se rellena de manera ficticia. La duración refleja el inicio de visita registrado; las mesas demo antiguas sin visita/fecha siguen mostrando Sin fecha. El reloj suma tiempo monotónico del navegador a la hora de la consulta del servidor: no usa la hora local del dispositivo como fuente de verdad ni persiste un contador que se reinicie al recargar.

## Persistencia y compatibilidad

Agregar tablas del módulo para layout, controles y datos adicionales de visita, sin reescribir migraciones anteriores. Evitar columnas duplicadas en las tablas compartidas. Autorización y aislamiento por restaurante también en API; transacción con bloqueo del restaurante y comparación de revisión antes del cambio. El WebSocket existente se invalida después de confirmar SQL.

Mantener las respuestas /tables y flujos anteriores compatibles. Las mesas no disponibles se excluyen de asignación pública y se impide crear pedidos/llegadas para ellas. La disponibilidad de mantenimiento no reemplaza los estados comerciales occupied/ordered/bill.

La integración con código compartido consiste en registrar el router/metadatos del módulo y dos puertos pequeños en los servicios existentes: require_ready en ensure_visit y unavailable_ids en la disponibilidad de reservas. Las validaciones y consultas nuevas permanecen en modules/floor. Una asignación no cambia ocupación ni supone seguimiento de personas por cámara. El motivo visible es el del control actual; el historial general de cambios sensibles es una tarea posterior de la fase 03.

## Verificación

Extensión floor_0007: `PUT /floor-visits/{id}/places` reemplaza una lista de lugares observados con expectedRevision. Lugar 1..30 único, dentro del conteo declarado; estados waiting/eating/finished/dirty/clear. Roles SERVICE, visita abierta y aislamiento por restaurante. Comida/vajilla usada requieren una entrega previa en la visita. `activeVisit.visual` expone origen manual, hora, revisión y lista; la persistencia queda en floor_place_observations. Para reducir/eliminar el conteo se deben quitar primero los lugares fuera del nuevo rango. Un 409 nunca sobrescribe cambios ajenos. Recoger platos cambia esta observación, no pedidos, pagos ni disponibilidad.

### Extensión aditiva de servicio (floor_0006)

`floor-state` incluye `serviceOrders` por mesa: id, descripción del pedido, estado, createdAt y updatedAt de pedidos no pagados/cancelados. Se leen en una consulta agrupada en memoria, no una petición por mesa. Las reglas de prioridad viven como función pura en `features/floor/service-signals.ts` y son compartidas por el tablero y las etiquetas del visor; no modifican el estado comercial.

Extensión de Cocina G04-T04: cada serviceOrder incluye revision y readyPreparations/servedPreparations (enteros no negativos o null). Son preparaciones físicas de platillo/extra, no unidades vendidas ni personas. Null conserva el desconocido cuando aún no existe seguimiento por componente; cero es un conteo registrado. Los contadores se agregan en SQL por pedido activo con aislamiento de restaurante, sin consultar catálogo ni reconstruir auditoría por mesa. Las unidades listas de pedidos en preparación generan una señal para abrir Pedidos y entregar cantidades; nunca entran en la lista de pedidos completos de la entrega rápida. Las observaciones de comida/vajilla siguen siendo manuales e independientes.

`PATCH /floor-visits/{visitId}/meal` recibe `expectedRevision` y `phase: unknown | dining | finishing`. Roles SERVICE, aislamiento por restaurante, visita abierta y comparación de revisión bajo bloqueo del restaurante; una revisión antigua devuelve 409. La tabla aislada `floor_meal_progress` referencia la visita y guarda autor/fecha/revisión. dining/finishing requieren una orden servida creada durante esa visita. No cambia pedidos, stock, pagos ni estados de visión. Se expone como `activeVisit.meal`; null significa sin observación, no comiendo ni terminado.

Los aros del visor usan un InstancedMesh adicional, con colores actualizados por el reloj sin reconstruir la escena cada segundo. La ocupación decorativa sigue siendo manual/declarada. La entrega rápida reutiliza la transición existente ready → served, incluyendo sus permisos y respuesta 409; no incorpora un atajo de cobro. Las pruebas sintéticas siguen exigiendo los mismos límites de render.

Pruebas del contrato: schemaVersion, límites/rotación, NaN, duplicados y null frente a cero. Durante integración: migración de SQLite y compatibilidad SQL/Postgres sin sintaxis específica, revisión concurrente 409, separación de restaurantes/roles, persistencia tras recarga y regresión del recorrido compartido. PostgreSQL real requiere una instancia de prueba: no se afirmará probado si solo se ejecuta SQLite.

Cierre de fase 02: 30 E2E compartidas, 31 pruebas Python y 10 Node correctas. Incluye captura 360/768/1440, entrada táctil emulada, reducción de movimiento, pérdida de contexto gráfico y reconexión. El resumen de pedidos usa agregación SQL y excluye pagados/cancelados. No se probó captura de cámara ni hardware táctil físico. Las compilaciones de E2E van a .next-e2e y no sobrescriben .next de desarrollo/producción local.

### Ocupación compartida y reserva próxima

`floor-state` añade `upcomingReservation` por mesa: la siguiente reserva `confirmed` en curso o que empieza en las próximas 3 horas (`id`, `name`, `guests`, `startsAt`, `endsAt`; instantes UTC). La ocupación se deriva en una sola función (`occupancy` en `features/floor/service-signals.ts`): bloqueada/en limpieza, ocupada (estado distinto de libre o visita abierta), reservada (libre con reserva próxima) o libre. La vista 2D, la maqueta 3D, la lista y el detalle usan el mismo color y texto. Si el restaurante aún no guardó una distribución, el plano muestra una cuadrícula automática (no persistida) con todas las mesas activas; «Editar distribución» parte de ella.
