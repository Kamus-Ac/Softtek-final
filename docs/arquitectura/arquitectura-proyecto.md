# Mapa de arquitectura del proyecto

Guía para encontrar **dónde está cada cosa, qué hace y qué archivos tocar**. Todas las rutas parten de `Softtek-final/`; los enlaces abren el código correspondiente. No corresponde a la carpeta antigua `restaurant-pos`.

Revisado contra el código local el **2026-12-05**. Describe la beta existente, no todas las funcionalidades del plan. El avance y la evidencia de cada entrega se registran en [Tasks gestion.md](<../Tasks gestion.md>).

## Índice

- [1. Buscar algo en segundos](#1-buscar-algo-en-segundos)
- [2. Árbol general y comunicación](#2-arbol-general-y-comunicacion)
- [3. Base de datos: ubicación, estructura y funcionamiento](#3-base-de-datos)
- [4. Gestión: pantallas, estilos y Three.js](#4-gestion)
- [5. Web pública](#5-web-publica)
- [6. Backend: API, reglas y seguridad](#6-backend)
- [7. Visión y simulación](#7-vision-y-simulacion)
- [8. Configuración, arranque y pruebas](#8-configuracion-arranque-y-pruebas)
- [9. Dónde hacer un cambio y cómo mantener este mapa](#9-cambios-y-mantenimiento)
- [10. Límites actuales y documentación relacionada](#10-limites-y-documentacion)

<a id="1-buscar-algo-en-segundos"></a>

## 1. Buscar algo en segundos

| Busco…                                     | Abro primero                                                                                                                                                                      | Para qué sirve                                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base de datos guardada en local            | `services/data/beta.sqlite`                                                                                                                                                       | Archivo SQLite generado; puede no existir antes del setup. [Explicación completa](#3-base-de-datos).                                                  |
| Tablas, columnas y relaciones              | [database/models.py](../../services/src/restaurant_backend/database/models.py) y [floor/models.py](../../services/src/restaurant_backend/modules/floor/models.py)                 | Modelos SQLAlchemy generales y extensión de Mesas.                                                                                                    |
| Conexión a SQLite/PostgreSQL               | [database/session.py](../../services/src/restaurant_backend/database/session.py) y [core/config.py](../../services/src/restaurant_backend/core/config.py)                         | Motor, sesiones y `DATABASE_URL`.                                                                                                                     |
| Datos demo / archivo seed.py               | [database/seed.py](../../services/src/restaurant_backend/database/seed.py)                                                                                                        | Carga Casa Demo; **no define el esquema ni contiene la base guardada**.                                                                               |
| Crear o cambiar una columna                | [migrations/versions/](../../services/migrations/versions)                                                                                                                        | Historial Alembic; acompaña al cambio de modelo.                                                                                                      |
| Pantalla o sección de Gestión              | [Índice de pantallas](#pantallas-gestion)                                                                                                                                         | Relación sección → componente → carpeta.                                                                                                              |
| Menú lateral y acceso por rol              | [config/navigation.ts](../../apps/gestion/src/config/navigation.ts)                                                                                                               | Pestañas visibles, etiquetas y pantalla inicial. El permiso real está en backend.                                                                     |
| Contenedor, sesión y navegación de Gestión | [ManagementApp.tsx](../../apps/gestion/src/features/workspace/components/ManagementApp.tsx), [use-workspace.ts](../../apps/gestion/src/features/workspace/hooks/use-workspace.ts) | Composición, estado compartido, consultas y eventos.                                                                                                  |
| Diseño y estilos                           | [styles/](../../apps/gestion/src/styles)                                                                                                                                          | CSS general, Resumen y Mesas; [detalle](#estilos-gestion).                                                                                            |
| Plano 2D/3D y Three.js                     | [features/floor/](../../apps/gestion/src/features/floor)                                                                                                                          | Visor, editor, mobiliario y señales; [mapa del 3D](#mapa-threejs).                                                                                    |
| Pedidos, cocina, cuenta y cobro demo       | [services/orders.py](../../services/src/restaurant_backend/services/orders.py)                                                                                                    | Reglas de estados; entrada HTTP en [routes/operations.py](../../services/src/restaurant_backend/api/routes/operations.py).                            |
| Menú de platillos y precios                | [ProductsScreen.tsx](../../apps/gestion/src/features/products/components/ProductsScreen.tsx) + [services/catalog.py](../../services/src/restaurant_backend/services/catalog.py)   | Interfaz y lógica de catálogo.                                                                                                                        |
| Página digital con GrapesJS                | [PageBuilder.tsx](../../apps/gestion/src/features/page-builder/components/PageBuilder.tsx) + [services/pages.py](../../services/src/restaurant_backend/services/pages.py)         | Borrador, guardado, publicación e historial.                                                                                                          |
| Reservas y disponibilidad                  | [services/reservations.py](../../services/src/restaurant_backend/services/reservations.py)                                                                                        | Reglas compartidas por ambas apps; no duplicarlas en frontend.                                                                                        |
| Web pública / página del restaurante       | [apps/publica/src/app/](../../apps/publica/src/app)                                                                                                                               | Directorio, ficha, cuenta y confirmación; [mapa](#5-web-publica).                                                                                     |
| API y rutas disponibles                    | [api/main.py](../../services/src/restaurant_backend/api/main.py), [api/routes/](../../services/src/restaurant_backend/api/routes)                                                 | Registro de rutas; documentación ejecutable en `http://127.0.0.1:3150/docs`.                                                                          |
| Inicio de sesión, permisos y contraseñas   | [services/auth.py](../../services/src/restaurant_backend/services/auth.py), [core/security.py](../../services/src/restaurant_backend/core/security.py)                            | Autenticación, autorización y hashes.                                                                                                                 |
| Actualización en tiempo real               | [api/realtime.py](../../services/src/restaurant_backend/api/realtime.py)                                                                                                          | Hub WebSocket `/ws`; las escrituras comerciales entran por HTTP.                                                                                      |
| Cámaras, zonas y SAM                       | [Índice de visión](#7-vision-y-simulacion)                                                                                                                                        | Distingue demo visual, API de eventos y analizador externo.                                                                                           |
| Datos precargados para recorrer Gestión    | [apps/gestion/simulation/](../../apps/gestion/simulation)                                                                                                                         | Fixtures, recorrido y perfil aislado; carga Python en [modules/simulation/seed.py](../../services/src/restaurant_backend/modules/simulation/seed.py). |
| Inventario y funciones futuras             | [Tasks gestion.md](<../Tasks gestion.md>) y [plan-gestion-brandon.md](../plan-gestion-brandon.md)                                                                                 | Son planificación: no existe todavía un módulo ejecutable de Inventario.                                                                              |
| Comandos y puertos                         | [package.json](../../package.json), [scripts/](../../scripts)                                                                                                                     | Orquestación local; [tabla de perfiles](#perfiles).                                                                                                   |
| Pruebas de un cambio                       | [Mapa de pruebas](#mapa-pruebas)                                                                                                                                                  | Backend, lógica frontend, navegador y contratos.                                                                                                      |

Consejo en VS Code: `Ctrl+P` para abrir un nombre de archivo; `Ctrl+Shift+F` para buscar un símbolo como `class Table`, `floor-layout` o `price_cents`. En la vista previa Markdown, el índice permite saltar directamente al área.

Para **crear un pedido/carrito**, abre [OrderComposer.tsx](../../apps/gestion/src/features/orders/components/OrderComposer.tsx). Para **configurar variantes y extras**, abre [ProductOptionsEditor.tsx](../../apps/gestion/src/features/products/components/ProductOptionsEditor.tsx). La validación/cotización real está en [modules/ordering/service.py](../../services/src/restaurant_backend/modules/ordering/service.py).

Para **cuentas y traslados**, consulta [OrderAccounts.tsx](../../apps/gestion/src/features/orders/components/OrderAccounts.tsx) y el módulo aditivo [accounts.py](../../services/src/restaurant_backend/modules/ordering/accounts.py), con modelos en [accounts_models.py](../../services/src/restaurant_backend/modules/ordering/accounts_models.py), rutas en [accounts_router.py](../../services/src/restaurant_backend/modules/ordering/accounts_router.py) y migración [0012_ordering_accounts.py](../../services/migrations/versions/0012_ordering_accounts.py). Las cuentas reparten unidades sin duplicar pedidos. Los documentos imprimibles están en [OrderDocuments.tsx](../../apps/gestion/src/features/orders/components/OrderDocuments.tsx), con validación pura en [documents.ts](../../apps/gestion/src/features/orders/documents.ts). Contratos vigentes: [beta-openapi.yaml](../contracts/beta-openapi.yaml); pruebas: [test_accounts.py](../../services/tests/test_accounts.py) y [gestion-ordering.spec.js](../../tests/gestion-ordering.spec.js).

Los **abonos y devoluciones demo** están en [payments.py](../../services/src/restaurant_backend/modules/ordering/payments.py), con libro SQL en [payments_models.py](../../services/src/restaurant_backend/modules/ordering/payments_models.py), rutas en [payments_router.py](../../services/src/restaurant_backend/modules/ordering/payments_router.py) y migración [0013_ordering_payments.py](../../services/migrations/versions/0013_ordering_payments.py). La UI es [AccountPayments.tsx](../../apps/gestion/src/features/orders/components/AccountPayments.tsx); sus pruebas están en [test_payments.py](../../services/tests/test_payments.py). Los recibos UUID protegen reintentos; no existe proveedor bancario. Reportes descuenta las devoluciones posteriores al cierre de las ventas registradas.

La **cancelación con motivo** se confirma en [CancelOrder.tsx](../../apps/gestion/src/features/orders/components/CancelOrder.tsx). [AccountAuditDetails.tsx](../../apps/gestion/src/features/orders/components/AccountAuditDetails.tsx) presenta los snapshots sensibles del historial y [TableBalance.tsx](../../apps/gestion/src/features/orders/components/TableBalance.tsx) consulta saldo neto desde la ficha de Mesas. Las regresiones de motivo, permisos, concurrencia y precios históricos están en [test_order_audit.py](../../services/tests/test_order_audit.py).

La **ficha de mesa** vive en [TableDetails.tsx](../../apps/gestion/src/features/floor/components/TableDetails.tsx), con pestañas Servicio/Cuenta/Administración y estilos en [table-details.css](../../apps/gestion/src/styles/table-details.css). [TableVisitPanel.tsx](../../apps/gestion/src/features/floor/components/TableVisitPanel.tsx) presenta comensales/tiempos/observaciones y [TableControlPanel.tsx](../../apps/gestion/src/features/floor/components/TableControlPanel.tsx) separa responsable y disponibilidad. Pruebas de captura persistente, teclado, móvil, desconexión y conflicto: [gestion-table-details.spec.js](../../tests/gestion-table-details.spec.js).

El **tablero de Cocina** es [KitchenBoard.tsx](../../apps/gestion/src/features/kitchen/components/KitchenBoard.tsx). Gerencia declara alérgenos/estación/estimación con [ProductKitchenEditor.tsx](../../apps/gestion/src/features/kitchen/components/ProductKitchenEditor.tsx) y [kitchen/profiles.py](../../services/src/restaurant_backend/modules/kitchen/profiles.py); [0014_kitchen_profiles.py](../../services/migrations/versions/0014_kitchen_profiles.py) crea la tabla aditiva. Ordering captura esa declaración en el snapshot de cada línea vendida. Se comprueba en [test_kitchen_profiles.py](../../services/tests/test_kitchen_profiles.py) y [gestion-kitchen.spec.js](../../tests/gestion-kitchen.spec.js).

Las **entregas parciales de platillos/extras** están en [kitchen/production.py](../../services/src/restaurant_backend/modules/kitchen/production.py), con estados/bitácora en [production_models.py](../../services/src/restaurant_backend/modules/kitchen/production_models.py) y migración [0015_kitchen_units.py](../../services/migrations/versions/0015_kitchen_units.py). [OrderProduction.tsx](../../apps/gestion/src/features/kitchen/components/OrderProduction.tsx) presenta cantidades e historial; [ProductionActions.tsx](../../apps/gestion/src/features/kitchen/components/ProductionActions.tsx) mantiene la confirmación estable al mover tickets de columna. Las cantidades de preparación se separan de las líneas/importes comerciales y cada acción comprueba la revisión del pedido. Pruebas: [test_kitchen_production.py](../../services/tests/test_kitchen_production.py).

Los **tiempos y correcciones** se presentan en [KitchenTime.tsx](../../apps/gestion/src/features/kitchen/components/KitchenTime.tsx), con [use-kitchen-clock.ts](../../apps/gestion/src/features/kitchen/hooks/use-kitchen-clock.ts) para hora del servidor y [KitchenSound.tsx](../../apps/gestion/src/features/kitchen/components/KitchenSound.tsx) para avisos optativos. [0016_kitchen_timing.py](../../services/migrations/versions/0016_kitchen_timing.py) agrega fechas de finalización desconocidas para datos anteriores; [test_kitchen_timing.py](../../services/tests/test_kitchen_timing.py) verifica migraciones, roles, correcciones y cierre.

La **coherencia Cocina/Mesas** se verifica en [test_kitchen_floor.py](../../services/tests/test_kitchen_floor.py). [floor/service.py](../../services/src/restaurant_backend/modules/floor/service.py) agrega cantidades físicas por pedido y [service-signals.ts](../../apps/gestion/src/features/floor/service-signals.ts) dirige las entregas parciales a Pedidos. [use-workspace.ts](../../apps/gestion/src/features/workspace/hooks/use-workspace.ts) recupera el estado al reconectar y aplaza actualizaciones durante una confirmación; los borradores no se reenvían automáticamente.

La **agenda de Reservas** está en [ReservationsScreen.tsx](../../apps/gestion/src/features/reservations/components/ReservationsScreen.tsx), con filtros/orden de CDMX en [agenda.ts](../../apps/gestion/src/features/reservations/agenda.ts). [services/reservations.py](../../services/src/restaurant_backend/services/reservations.py) interpreta las fechas locales que SQLite conserva sin offset antes de serializarlas como UTC. Pruebas: [reservation-agenda.test.js](../../tests/reservation-agenda.test.js), [test_reservation_times.py](../../services/tests/test_reservation_times.py) y [gestion-reservations.spec.js](../../tests/gestion-reservations.spec.js).

La **asignación de reserva** usa [ReservationComposer.tsx](../../apps/gestion/src/features/reservations/components/ReservationComposer.tsx) y `/reservation-availability` en [operations.py](../../services/src/restaurant_backend/api/routes/operations.py), con el DTO [booking/schemas.py](../../services/src/restaurant_backend/modules/booking/schemas.py). Reutiliza `reservations.available`, también consumido por Pública. [test_reservation_availability.py](../../services/tests/test_reservation_availability.py) verifica permisos, capacidad, bloqueos, contrato y asignación concurrente entre los dos canales. No hay migración SQL nueva.

Las **confirmaciones y cambios de reserva** están en [ReservationAction.tsx](../../apps/gestion/src/features/reservations/components/ReservationAction.tsx) y el mismo compositor. `ReservationTransition`/`ReservationSchedule` comparan una huella del estado (`expectedVersion`) bajo bloqueo; reprogramar conserva identidad y genera aviso demo. Llegada crea el conteo con origen reservation en VisitDetails. [test_reservation_changes.py](../../services/tests/test_reservation_changes.py) cubre concurrencia, permisos, estado, horario, llegada y contrato.

La **integración del original** añade el editor [PageBuilder.tsx](../../apps/gestion/src/features/page-builder/components/PageBuilder.tsx), su [CodeWorkspace.tsx](../../apps/gestion/src/features/page-builder/editor/components/CodeWorkspace.tsx) y [Zomak AI](../../services/src/restaurant_backend/modules/zomak_ai/service.py), descrito en [zomak-ai.md](../zomak-ai.md). El piloto de visión se conecta mediante [LiveVisionPanel.tsx](../../apps/gestion/src/features/vision/components/LiveVisionPanel.tsx) y [vision_live.py](../../services/src/restaurant_backend/services/vision_live.py). Sus pruebas usan dobles del proveedor y cuadros de prueba; importar este código no activa dispositivos ni servicios externos.

<a id="2-arbol-general-y-comunicacion"></a>

## 2. Árbol general y comunicación

Los árboles muestran **rutas relevantes**, no todos los archivos. `(generado)` significa que no es código fuente ni se sube a Git.

```text
Softtek-final/
|-- README.md                       Qué es el producto
|-- package.json                    Comandos conjuntos; no es otro backend
|-- apps/
|   |-- gestion/                    React + Next.js + TypeScript: operación interna
|   |   |-- src/                    Pantallas, estado, componentes y estilos
|   |   |-- public/                 Manifest, service worker e icono de la PWA
|   |   |-- simulation/             Datos y recorrido de simulación de Gestión
|   |   |-- package.json            Dependencias y comandos propios
|   |   |-- next.config.ts          Configuración Next y directorios de compilación
|   |   '-- .env.example            Ejemplo de variables, sin secretos
|   '-- publica/                    React + Next.js + TypeScript: comensales
|       |-- src/                    Directorio, fichas, reservas y cuenta
|       |-- package.json
|       |-- next.config.ts
|       '-- .env.example
|-- services/                       Proyecto Python del backend y visión
|   |-- src/restaurant_backend/     Paquete importable de la API y reglas
|   |-- migrations/                 Historial SQL con Alembic
|   |-- tests/                      Pruebas del paquete Python
|   |-- vision/                     Analizador SAM y puente de eventos
|   |-- data/                       SQLite y datos locales (generado, ignorado)
|   |-- pyproject.toml              Dependencias Python y configuración de herramientas
|   |-- uv.lock                     Versiones resueltas de Python
|   |-- alembic.ini
|   '-- .env.example
|-- scripts/                        Arranque y pruebas coordinadas
|-- tests/                          Pruebas Node y de navegador entre proyectos
|-- contracts/                      Contrato objetivo compartido; no toda la API vigente
|-- docs/                           Guías, arquitectura, planes y tareas
|-- simulacion.1/                   Material del video y fotogramas de referencia
|   '-- simulacion/                 JPEG numerados que consume la demo
|-- playwright.config.js
'-- LICENSE
```

Cada app tiene su propio entorno de dependencias; el backend tiene un único proyecto Python. No hay una carpeta `beta/` conteniendo las aplicaciones.

```text
Personal -> apps/gestion ---- HTTP /api + avisos /ws ---+
                                                     |-> services -> SQL
Cliente  -> apps/publica ---- HTTP /public y /api -----+
                                                     |
SAM local -> services/vision/bridge.py -> HTTP ingest -+
```

Las apps **no leen SQLite directamente ni importan Python**. La API concentra permisos, transacciones y reglas compartidas. El editor GrapesJS y el visor Three.js forman parte de Gestión; no son nuevos servicios.

<a id="3-base-de-datos"></a>

## 3. Base de datos: ubicación, estructura y funcionamiento

### 3.1 Las cinco ubicaciones que importa distinguir

```text
services/
|-- data/
|   '-- beta.sqlite                           DATOS guardados en modo local normal
|-- src/restaurant_backend/
|   |-- core/config.py                        CONFIGURACIÓN: URL de la base
|   |-- database/
|   |   |-- models.py                         ESTRUCTURA: tablas y columnas generales
|   |   |-- session.py                        CONEXIÓN: engine y sesiones SQLAlchemy
|   |   |-- seed.py                           EJEMPLOS: carga inicial de Casa Demo
|   |   '-- __init__.py                       Inicialización del paquete Python
|   '-- modules/
|       |-- floor/models.py                   ESTRUCTURA: extensión aislada de Mesas
|       '-- simulation/seed.py                EJEMPLOS: restaurante de simulación
|-- migrations/
|   |-- env.py                                Conecta Alembic con modelos/configuración
|   '-- versions/                             CAMBIOS de estructura versionados
'-- .env                                      Configuración local privada, no versionada
```

**Respuesta rápida:** la base local por defecto es `services/data/beta.sqlite`. Se crea al preparar el entorno. Si se configura `DATABASE_URL`, la base activa puede estar en otra ubicación o en PostgreSQL; no asumir que el archivo local es el que usa una sesión concreta.

- [core/config.py](../../services/src/restaurant_backend/core/config.py) lee `services/.env` y variables de entorno con Pydantic Settings.
- [database/session.py](../../services/src/restaurant_backend/database/session.py) construye el motor SQLAlchemy y la fábrica de sesiones. Para SQLite activa claves foráneas y espera de bloqueo; para PostgreSQL usa el controlador psycopg.
- [database/models.py](../../services/src/restaurant_backend/database/models.py) define clases Python mapeadas a tablas, tipos, restricciones y claves foráneas.
- [modules/floor/models.py](../../services/src/restaurant_backend/modules/floor/models.py) utiliza el mismo `Base` y la misma base: **no es una segunda base de Mesas**.
- `__init__.py` identifica un paquete Python; no es donde se diseñan las tablas.

SQLite es el motor local de la beta. La configuración contempla PostgreSQL/Neon, pero la validación sobre PostgreSQL real sigue pendiente. No guardar una URL con contraseña en frontend ni en este documento.

### 3.2 Qué información se guarda y en qué tabla

Modelos generales: [database/models.py](../../services/src/restaurant_backend/database/models.py).

| Área                   | Tablas SQL                                                 | Contenido                                                                     |
| ---------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Restaurantes           | `restaurants`                                              | Perfil del negocio, slug y configuración operativa.                           |
| Usuarios y acceso      | `users`, `sessions`                                        | Roles, pertenencia al restaurante, hashes de contraseña/token y vencimiento.  |
| Mesas                  | `restaurant_tables`, `table_visits`                        | Catálogo/capacidad/estado y cada visita con apertura, atención y cierre.      |
| Menú                   | `products`                                                 | Platillos/bebidas, categoría, precio y estado.                                |
| Pedidos                | `orders`, `order_items`                                    | Estado del pedido y sus líneas con cantidad, nombre y precio capturados.      |
| Reservas               | `reservations`                                             | Restaurante/mesa, cliente, horario, estado y acceso a confirmación.           |
| Página digital         | `restaurant_pages`, `page_versions`                        | Proyecto de GrapesJS, borrador, HTML/CSS publicados e historial.              |
| Correo demo            | `mail_outbox`                                              | Mensajes registrados para inspección; no implica envío por proveedor externo. |
| Zonas y observación    | `zones`, `vision_events`, `vision_state`, `vision_sources` | Polígonos de cámara, eventos, estado y fuente configurada.                    |
| Dispositivos de visión | `vision_devices`, `vision_receipts`, `vision_tracking`     | Registro/revocación, deduplicación y seguimiento del puente.                  |

Extensión de Mesas: [modules/floor/models.py](../../services/src/restaurant_backend/modules/floor/models.py).

| Tabla SQL                  | Qué guarda / referencia principal                                                        |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| `floor_layouts`            | Documento JSON del plano por restaurante: áreas y colocación de mesas; revisión y autor. |
| `floor_visit_details`      | Conteo declarado de comensales por visita; `null` significa desconocido, no cero.        |
| `floor_table_controls`     | Mesa lista/en limpieza/bloqueada, motivo, mesero asignado y revisión.                    |
| `floor_meal_progress`      | Observación general de la visita: desconocido/comiendo/terminando.                       |
| `floor_place_observations` | Documento de estados por lugar: esperando/comiendo/terminó/vajilla por recoger/retirado. |

Relaciones principales, simplificadas:

La extensión de Pedidos está en [modules/ordering/models.py](../../services/src/restaurant_backend/modules/ordering/models.py). `ordering_product_options` guarda grupos/opciones con revisión por producto; `ordering_line_details` referencia `order_items` y conserva posición, notas y selecciones capturadas. No duplica las tablas generales ni cambia importes de pedidos anteriores.

G03-T02 añade `ordering_order_state` (revisión y visita conocida), `ordering_order_events` (transiciones con autor capturado) y `ordering_requests` (recibos por restaurante/UUID/usuario). La lógica está en [ordering/history.py](../../services/src/restaurant_backend/modules/ordering/history.py), las rutas/DTO en el mismo módulo y la consulta visual en [OrderHistory.tsx](../../apps/gestion/src/features/orders/components/OrderHistory.tsx). Los pedidos antiguos conservan su falta de historial, sin reconstrucciones ficticias. El contrato beta quedó contrastado con los DTO y las respuestas reales.

```text
restaurants
|-- users / products / restaurant_pages / zones / vision_*
|-- floor_layouts
|-- reservations ------------------------> restaurant_tables
'-- restaurant_tables
    |-- floor_table_controls
    |-- orders
    |   '-- order_items -----------------> products (cuando aplica)
    '-- table_visits
        |-- floor_visit_details
        |-- floor_meal_progress
        '-- floor_place_observations
```

El dibujo orienta la búsqueda; las claves foráneas y restricciones exactas se consultan en los modelos y migraciones.

Reglas importantes:

- El aislamiento por restaurante lo aplican los permisos y filtros del backend; no basta con ocultar botones ni se presupone RLS de PostgreSQL.
- Los importes usan enteros en **centavos** (`price_cents`, `total_cents`); el formato monetario se aplica al mostrarlos.
- Las utilidades del backend trabajan con fechas UTC; revisar [core/security.py](../../services/src/restaurant_backend/core/security.py) y los `lib/format.ts` al cambiar horarios.
- Plano físico, estado comercial de una mesa y observaciones de comida son conceptos separados. Cambiar una figura del 3D no debe cobrar ni entregar un pedido.
- Las observaciones de comida/lugares son manuales; no equivalen a reconocer personas o platos por cámara.

### 3.3 Migraciones: cómo evoluciona la estructura

[services/migrations/versions/](../../services/migrations/versions) conserva la secuencia actual:

```text
0001_initial_schema.py       revision 0001        Esquema general
'-- 0002_vision_devices.py   revision 0002        Dispositivos y transporte de visión
    '-- 0003_floor_layout.py        floor_0003    Plano guardado
        '-- 0004_floor_visits.py    floor_0004    Conteo por visita
            '-- 0005_floor_controls.py  floor_0005    Control de mesa
                '-- 0008_floor_meal_progress.py  floor_0006    Avance de comida
                    '-- 0009_floor_places.py     floor_0007    Observación por lugar
                        '-- 0010_ordering_options.py  ordering_0008    Opciones y notas por línea
                            '-- 0011_ordering_history.py  ordering_0009    Revisiones, eventos y recibos
                                '-- 0012_ordering_accounts.py  ordering_0010    Cuentas y traslados
                                    '-- 0013_ordering_payments.py  ordering_0011    Libro de pagos demo
                                        '-- 0014_kitchen_profiles.py  kitchen_0012    Declaraciones de preparación
                                            |-- 0015_kitchen_units.py  kitchen_0013    Unidades, estaciones y bitácora
                                            '-- 0016_kitchen_timing.py kitchen_0014    Fechas y correcciones auditadas
```

[cli.py](../../services/src/restaurant_backend/cli.py) ejecuta `alembic upgrade head` con el comando:

```powershell
uv run --project services python -m restaurant_backend.cli migrate
```

Antes de migrar una base con datos valiosos: verificar la URL de destino y disponer de respaldo. No modificar una migración ya compartida para introducir otro cambio; agregar una nueva y coordinar su revisión con Backend. Arrancar `serve` normalmente **no aplica migraciones ni carga datos**. Existe inicialización automática restringida a pruebas; no utilizarla para bases reales.

### 3.4 Seed no es migración

[database/seed.py](../../services/src/restaurant_backend/database/seed.py) crea Casa Demo, seis mesas, usuarios demo, cuatro productos y un borrador de página. Si encuentra el restaurante `demo`, no lo vuelve a crear: **no sincroniza ni restablece todos sus datos**.

La carga se ejecuta explícitamente mediante `seed-demo`, también incluida en `npm run setup`. Es solo para desarrollo/pruebas, nunca para preparar datos de producción.

La simulación usa otro cargador, otra base y datos más amplios: [modules/simulation/seed.py](../../services/src/restaurant_backend/modules/simulation/seed.py). No copiar fixtures manualmente dentro de `beta.sqlite`.

<a id="4-gestion"></a>

## 4. Gestión: pantallas, estilos y Three.js

### 4.1 Entrada y organización

```text
apps/gestion/src/
|-- app/
|   |-- page.tsx                 Entrada: renderiza ManagementApp
|   '-- layout.tsx               Layout raíz e importación de estilos
|-- features/
|   |-- workspace/
|   |   |-- components/ManagementApp.tsx     Compone login y sección activa
|   |   |-- components/WorkspaceShell.tsx    Menú, cabecera y estructura responsive
|   |   |-- components/WorkspaceModal.tsx    Despacho de modales compartidos
|   |   '-- hooks/use-workspace.ts          Sesión, restaurante, API y refresco
|   |-- dashboard/               Resumen
|   |-- floor/                   Mesas, plano y atención
|   |-- orders/                  Pedidos y Cocina
|   |-- reservations/            Reservas
|   |-- products/                Menú
|   |-- users/                   Equipo
|   |-- restaurants/             Restaurantes y Configuración
|   |-- alerts/                  Alertas
|   |-- reports/                 Reportes
|   |-- mail/                    Correos demo
|   |-- vision/                  Fuente, zonas y demo de visión
|   |-- page-builder/            Editor GrapesJS
|   '-- simulation/              Ayuda del recorrido precargado
|-- components/ui/               Controles y modal reutilizables
|-- config/navigation.ts         Pestañas y etiquetas por rol
|-- lib/api-client.ts            HTTP, Bearer y tratamiento de errores
|-- lib/format.ts                Formatos de presentación
|-- types/domain.ts              Tipos TypeScript del dominio/API
'-- styles/                      CSS
```

Actualmente las secciones de Gestión son pestañas dentro de `/`, **no rutas Next independientes**. [ManagementApp.tsx](../../apps/gestion/src/features/workspace/components/ManagementApp.tsx) decide qué pantalla mostrar mediante `c.tab`; [navigation.ts](../../apps/gestion/src/config/navigation.ts) define su acceso visible.

[use-workspace.ts](../../apps/gestion/src/features/workspace/hooks/use-workspace.ts) conecta sesión, restaurante seleccionado, carga de recursos, acciones y avisos WebSocket. Algunas secciones tienen hooks especializados. El cliente HTTP está en [lib/api-client.ts](../../apps/gestion/src/lib/api-client.ts); los tipos de respuesta en [types/domain.ts](../../apps/gestion/src/types/domain.ts) deben cambiar junto con el contrato del servidor.

<a id="pantallas-gestion"></a>

### 4.2 Pantalla → archivo principal

Todos estos componentes están dentro de `apps/gestion/src/features/`:

| Sección / pestaña                       | Archivo de entrada                                                                                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Resumen / `dashboard`                   | [dashboard/components/DashboardScreen.tsx](../../apps/gestion/src/features/dashboard/components/DashboardScreen.tsx)             |
| Mesas / `floor`                         | [floor/components/FloorScreen.tsx](../../apps/gestion/src/features/floor/components/FloorScreen.tsx)                             |
| Pedidos / `orders` y Cocina / `kitchen` | [orders/components/OrdersScreen.tsx](../../apps/gestion/src/features/orders/components/OrdersScreen.tsx)                         |
| Reservas / `reservations`               | [reservations/components/ReservationsScreen.tsx](../../apps/gestion/src/features/reservations/components/ReservationsScreen.tsx) |
| Menú / `products`                       | [products/components/ProductsScreen.tsx](../../apps/gestion/src/features/products/components/ProductsScreen.tsx)                 |
| Equipo / `users`                        | [users/components/UsersScreen.tsx](../../apps/gestion/src/features/users/components/UsersScreen.tsx)                             |
| Configuración / `settings`              | [restaurants/components/SettingsScreen.tsx](../../apps/gestion/src/features/restaurants/components/SettingsScreen.tsx)           |
| Restaurantes / `restaurants`            | [restaurants/components/RestaurantsScreen.tsx](../../apps/gestion/src/features/restaurants/components/RestaurantsScreen.tsx)     |
| Alertas / `alerts`                      | [alerts/components/AlertsScreen.tsx](../../apps/gestion/src/features/alerts/components/AlertsScreen.tsx)                         |
| Reportes / `reports`                    | [reports/components/ReportsScreen.tsx](../../apps/gestion/src/features/reports/components/ReportsScreen.tsx)                     |
| Correos demo / `mail`                   | [mail/components/MailScreen.tsx](../../apps/gestion/src/features/mail/components/MailScreen.tsx)                                 |
| Visión y zonas / `vision`               | [vision/components/VisionScreen.tsx](../../apps/gestion/src/features/vision/components/VisionScreen.tsx)                         |
| Página digital / `page`                 | [page-builder/components/PageBuilder.tsx](../../apps/gestion/src/features/page-builder/components/PageBuilder.tsx)               |

Resumen obtiene sus indicadores mediante [use-dashboard-snapshot.ts](../../apps/gestion/src/features/dashboard/hooks/use-dashboard-snapshot.ts); sus componentes visuales están en la misma feature. La ayuda de simulación está en [SimulationGuide.tsx](../../apps/gestion/src/features/simulation/components/SimulationGuide.tsx).

<a id="estilos-gestion"></a>

### 4.3 Dónde cambiar el diseño

| Archivo dentro de `apps/gestion/src/styles/`                               | Responsabilidad                                                |
| -------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [globals.css](../../apps/gestion/src/styles/globals.css)                   | Base global y estilos compartidos de las pantallas existentes. |
| [workspace.css](../../apps/gestion/src/styles/workspace.css)               | Contenedor de trabajo, navegación y adaptación.                |
| [dashboard.css](../../apps/gestion/src/styles/dashboard.css)               | Muestra UX/UI de Resumen; contexto `dashboard-shell`.          |
| [floor.css](../../apps/gestion/src/styles/floor.css)                       | Visor, editor y componentes de plano.                          |
| [floor-operations.css](../../apps/gestion/src/styles/floor-operations.css) | Tablero de servicio de Mesas; contexto `floor-shell`.          |

Se importan desde [app/layout.tsx](../../apps/gestion/src/app/layout.tsx). Los estilos nuevos de Resumen/Mesas no significan que todas las secciones ya tengan ese rediseño. Mantener el alcance de los selectores al modificar una sola pantalla.

PWA: [public/manifest.webmanifest](../../apps/gestion/public/manifest.webmanifest), [public/sw.js](../../apps/gestion/public/sw.js) e [icon.svg](../../apps/gestion/public/icon.svg). La caché/consulta sin conexión no es una segunda base de negocio ni permite asumir que las escrituras offline se sincronizan solas.

<a id="mapa-threejs"></a>

### 4.4 Mesas, plano y Three.js

```text
apps/gestion/src/features/floor/
|-- components/
|   |-- FloorScreen.tsx              Entrada de Mesas
|   |-- FloorServiceBoard.tsx        Prioridades y acciones de atención
|   |-- FloorPlanPanel.tsx           Integra plano, área y selección
|   |-- FloorCanvas.tsx              Adaptador React del visor Three.js
|   |-- FloorLayoutEditor.tsx        Edición de distribución y dimensiones
|   |-- TableVisitPanel.tsx          Visita activa y comensales
|   |-- TableControlPanel.tsx        Limpieza, bloqueo y asignación
|   |-- MealProgressControls.tsx     Observación general de comida
|   '-- PlaceServiceControls.tsx     Observación manual por lugar
|-- hooks/use-floor-state.ts         Estado operativo desde la API
|-- hooks/use-floor-layout.ts        Carga/guardado del plano y revisiones
|-- types.ts                        Tipos del contrato de Mesas
|-- elapsed.ts                      Contadores y reloj de espera
|-- service-signals.ts              Reglas de prioridad compartidas por HTML y 3D
|-- service-badges.ts               Distribución en pantalla, colisiones y prioridades
|-- service-glyph.ts                Pictogramas dibujados en canvas
|-- service-props.ts                Platos, comida, brazos y globos del servicio
|-- visual-service.ts               Lugares compartidos por sillas, figuras y platos
|-- scene.ts                        Escena, cámara, selección, render y recursos GPU
'-- diorama.ts                      Mobiliario, sillas y figuras
```

Para cambiar **cómo se ve una mesa**, empezar en [diorama.ts](../../apps/gestion/src/features/floor/diorama.ts). Para cámara, zoom, raycast o limpieza de recursos, abrir [scene.ts](../../apps/gestion/src/features/floor/scene.ts). Para decidir **qué mesa atender primero**, revisar [service-signals.ts](../../apps/gestion/src/features/floor/service-signals.ts), no dibujar otra regla distinta dentro del renderer.

Plano: `floor_layouts.document_json` guarda la distribución; el catálogo de mesas y las visitas aportan el estado operativo. Ambos modos 2D/3D reutilizan el plano. Las zonas de cámara son polígonos de imagen: **no equivalen automáticamente a coordenadas físicas del salón**.

Backend correspondiente: [modules/floor/](../../services/src/restaurant_backend/modules/floor) y su contrato en [arquitectura/mesas-plano.md](mesas-plano.md).

La representación por lugar vive en `visual-service.ts` y `service-props.ts`: solo dibuja comida/vajilla declarada en una observación manual, no la deduce del número de productos. `service-glyph.ts` dibuja iconos y nombres; `service-badges.ts` distribuye sus globos sin colisiones, priorizando acciones y reservando el detalle seleccionado. `components/ServiceVisualLegend.tsx` explica sus significados. Las animaciones se limitan a 24 actualizaciones por segundo y se pausan por control del usuario, reducción de movimiento, falta de visibilidad o datos vencidos.

### 4.5 Pedidos y opciones

```text
apps/gestion/src/features/
|-- orders/
|   |-- components/OrdersScreen.tsx          Tarjetas de Pedidos y Cocina
|   |-- components/OrderComposer.tsx         Catálogo, carrito y envío
|   |-- components/OrderAccounts.tsx         Distribución, pagos e historial de visita
|   |-- components/CancelOrder.tsx           Motivo y revisión de cancelación
|   |-- components/OrderDocuments.tsx        Comanda, precuenta y comprobante demo
|   |-- components/TableBalance.tsx          Saldo neto consultado desde Mesas
|   '-- draft.ts                             Validación/estimación del borrador
'-- products/components/ProductOptionsEditor.tsx   Configuración desde Menú

services/src/restaurant_backend/modules/ordering/
|-- router.py                  /ordering-menu y /products/{pid}/options
|-- schemas.py                 Grupos, opciones, mínimos/máximos y revisión
|-- models.py                  Tablas adicionales
|-- history.py                 Revisiones, eventos y recibos de pedidos
|-- accounts.py                Distribución y traslados auditados
|-- payments.py                Abonos, devoluciones y recibos UUID demo
'-- service.py                 Cotización real y snapshots por línea
```

El compositor se abre desde `WorkspaceModal`; utiliza `styles/orders.css` con alcance limitado. Consulta un catálogo para servicio, conserva preparaciones distintas y envía notas/opciones por línea. `services/orders.py` reutiliza la validación del módulo, crea las líneas y captura sus metadatos. El servidor valida revisiones/precios y no toma un importe libre del cliente.

Los grupos se gestionan con revisión en Menú y se filtran por restaurante. Una opción retirada o un precio cambiado rechaza el pedido sin crear líneas. El borrador permite actualizar catálogo conservando cantidades/notas; los datos comerciales solo se confirman al guardar. La deduplicación e historial de G03-T02 se validan en servidor; cuentas, pagos y cancelaciones agregan revisiones, motivos y snapshots sin duplicar las líneas comerciales.

<a id="5-web-publica"></a>

## 5. Web pública

```text
apps/publica/src/
|-- app/
|   |-- page.tsx                 /                     Directorio
|   |-- [slug]/page.tsx          /<slug>               Restaurante y página publicada
|   |-- cuenta/page.tsx          /cuenta               Sesión y reservas del cliente
|   |-- reserva/[id]/page.tsx    /reserva/<id>         Confirmación de reserva
|   |-- layout.tsx              Layout raíz
|   |-- error.tsx               Recuperación de errores
|   |-- not-found.tsx            Página no encontrada
|   |-- robots.ts
|   '-- sitemap.ts
|-- features/
|   |-- discovery/components/DirectoryScreen.tsx
|   |-- restaurants/components/RestaurantScreen.tsx
|   |-- restaurants/services/public-api.ts           Consultas desde servidor Next
|   |-- reservations/components/ReservationForm.tsx
|   |-- reservations/components/ConfirmationScreen.tsx
|   |-- account/components/AccountScreen.tsx
|   '-- auth/components/CustomerSession.tsx
|-- components/layout/PublicHeader.tsx
|-- components/ui/Field.tsx
|-- lib/api-client.ts           Solicitudes desde navegador
|-- lib/format.ts
|-- types/domain.ts
'-- styles/globals.css
```

Entrada al directorio: [app/page.tsx](../../apps/publica/src/app/page.tsx). Ficha: [app/[slug]/page.tsx](../../apps/publica/src/app/[slug]/page.tsx). Formulario: [ReservationForm.tsx](../../apps/publica/src/features/reservations/components/ReservationForm.tsx).

[public-api.ts](../../apps/publica/src/features/restaurants/services/public-api.ts) es código **solo de servidor**: consulta FastAPI para el directorio y las fichas sin caché de respuesta. [lib/api-client.ts](../../apps/publica/src/lib/api-client.ts) atiende acciones del navegador. No intercambiar variables privadas del servidor con variables `NEXT_PUBLIC_*`.

La página pública consume la versión publicada del restaurante; guardar un borrador en GrapesJS no lo publica. Reservas y disponibilidad siguen las reglas de `services/reservations.py`, también utilizadas desde Gestión.

<a id="6-backend"></a>

## 6. Backend: API, reglas y seguridad

### 6.1 Árbol y responsabilidades

```text
services/src/restaurant_backend/
|-- cli.py                      Entrada de comandos: serve, migrate, seed, vision-demo
|-- api/
|   |-- main.py                 Crea FastAPI, CORS, errores, /health, /ws y routers
|   |-- dependencies.py         Sesión SQL, usuario autenticado, commit y aviso
|   |-- realtime.py             Hub WebSocket por restaurante
|   '-- routes/                 Adaptadores HTTP por área
|-- core/
|   |-- config.py               Entorno y valores por defecto
|   |-- security.py             Contraseñas/tokens y utilidades de fecha
|   '-- errors.py               Errores y validaciones de dominio
|-- database/                   Modelos generales, conexión y seed
|-- schemas/inputs.py           Validación Pydantic de entradas compartidas
|-- services/                   Reglas de negocio; no son procesos independientes
|-- modules/
|   |-- floor/                  Extensión aislada de Mesas/Plano
|   |   |-- router.py           Rutas
|   |   |-- schemas.py          DTO y validaciones
|   |   |-- models.py           Tablas adicionales
|   |   |-- service.py          Casos de uso
|   |   '-- availability.py     Disponibilidad operativa compartida
|   |-- ordering/               Opciones de producto y metadatos de líneas
|   |   |-- router.py           Catálogo operativo y edición de opciones
|   |   |-- schemas.py          Validaciones y revisión
|   |   |-- models.py           Tablas adicionales
|   |   '-- service.py          Cotización y snapshots
|   '-- simulation/             Cargador explícito de datos de pruebas manuales
'-- vision/
    |-- adapters.py             Adaptadores de observación de la demo
    '-- rules.py                Reglas de atención
```

`services/` en la raíz es el **proyecto Python completo**. `restaurant_backend/services/` es solo su carpeta interna de **casos de uso**. `services/vision/` en la raíz del proyecto Python contiene el analizador/puente independiente; no confundirlo con `restaurant_backend/vision/`.

### 6.2 Área → ruta HTTP → lógica

Las rutas específicas se consultan en Swagger; `{rid}` significa ID del restaurante.

| Área                                                | Adaptador HTTP                                                                                                                                                                      | Reglas principales                                                                                                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login, registro, sesión y reservas de cuenta        | [routes/auth.py](../../services/src/restaurant_backend/api/routes/auth.py): `/api/auth/*`, `/api/customer/*`                                                                        | [services/auth.py](../../services/src/restaurant_backend/services/auth.py)                                                                                          |
| Restaurantes, mesas, productos y equipo             | [routes/catalog.py](../../services/src/restaurant_backend/api/routes/catalog.py): `/api/restaurants/*`                                                                              | [services/catalog.py](../../services/src/restaurant_backend/services/catalog.py)                                                                                    |
| Pedidos y acciones de mesa                          | [routes/operations.py](../../services/src/restaurant_backend/api/routes/operations.py): `/api/restaurants/{rid}/orders`, `/tables/{tid}/{action}`                                   | [services/orders.py](../../services/src/restaurant_backend/services/orders.py)                                                                                      |
| Reservas y reportes de Gestión                      | [routes/operations.py](../../services/src/restaurant_backend/api/routes/operations.py): `/reservations`, `/reports`, `/mail` bajo el restaurante                                    | [reservations.py](../../services/src/restaurant_backend/services/reservations.py), [reports.py](../../services/src/restaurant_backend/services/reports.py)          |
| Directorio, ficha, disponibilidad y reserva pública | [routes/public.py](../../services/src/restaurant_backend/api/routes/public.py): `/public/*`                                                                                         | Catálogo, reservas y página publicada                                                                                                                               |
| Editor, publicación e historial                     | [routes/pages.py](../../services/src/restaurant_backend/api/routes/pages.py): `/api/restaurants/{rid}/page/*`                                                                       | [services/pages.py](../../services/src/restaurant_backend/services/pages.py)                                                                                        |
| Zonas, eventos, fuente y dispositivos               | [routes/vision.py](../../services/src/restaurant_backend/api/routes/vision.py)                                                                                                      | [services/vision.py](../../services/src/restaurant_backend/services/vision.py), [vision_device.py](../../services/src/restaurant_backend/services/vision_device.py) |
| Plano, visita, control y observaciones              | [modules/floor/router.py](../../services/src/restaurant_backend/modules/floor/router.py): `/floor-layout`, `/floor-state`, `/floor-visits/*`, `/floor-tables/*` bajo el restaurante | [modules/floor/service.py](../../services/src/restaurant_backend/modules/floor/service.py)                                                                          |

Las respuestas comunes se transforman en [services/serialization.py](../../services/src/restaurant_backend/services/serialization.py). Mesas tiene además sus DTO propios. Añadir un campo al modelo no lo expone automáticamente en la respuesta.

### 6.3 Ejemplo: guardar una observación de una mesa

```text
PlaceServiceControls.tsx
'-- cliente HTTP de Gestión
    '-- PUT /api/restaurants/{rid}/floor-visits/{visit_id}/places
        '-- modules/floor/router.py + schemas.py
            |-- api/dependencies.py       Usuario y sesión SQL
            '-- modules/floor/service.py  Permisos, visita activa y revisión
                '-- floor_place_observations
                    '-- commit SQL
                        '-- Hub /ws: aviso de recurso cambiado
                            '-- Gestión consulta de nuevo y redibuja HTML/3D
```

[dependencies.py](../../services/src/restaurant_backend/api/dependencies.py) hace rollback si falla la petición. Su función `commit` confirma SQL **antes** de emitir el aviso. El WebSocket sirve para notificar cambios, no para ejecutar comandos comerciales. Las extensiones con revisión rechazan ediciones obsoletas mediante `409`; la interfaz debe refrescar y conservar el borrador cuando corresponda.

La autorización real está en [services/auth.py](../../services/src/restaurant_backend/services/auth.py) y cada caso de uso. El acceso de empleados y los tokens de dispositivos de visión son mecanismos distintos. No colocar contraseñas, tokens o URLs privadas en fixtures, Markdown o variables `NEXT_PUBLIC_*`.

### 6.4 Contrato vigente frente a contrato objetivo

- **Ejecutable hoy:** `/api`, `/public`, `/ws`; `/docs` y `/openapi.json` los genera la instancia FastAPI. Consultarlos en el puerto del perfil activo.
- **Documentación beta:** [docs/contracts/beta-openapi.yaml](../contracts/beta-openapi.yaml) y [vision-ingest.schema.json](../contracts/vision-ingest.schema.json). Si difieren de la ejecución, contrastar y corregir, no asumir compatibilidad.
- **Objetivo compartido del equipo:** [contracts/openapi.yaml](../../contracts/openapi.yaml), [events.schema.json](../../contracts/events.schema.json) y ejemplos. Plantean `/api/v1` y convenciones como UUID/JWT que todavía requieren convergencia con la beta.

No cambiar una URL del cliente a `/api/v1` únicamente porque aparezca en el contrato objetivo. Ver [contratos.md](../contratos.md).

<a id="7-vision-y-simulacion"></a>

## 7. Visión y simulación

### 7.1 Las tres piezas de visión

```text
apps/gestion/src/features/vision/
'-- components/VisionScreen.tsx          Fuente, zonas y observaciones de demo

services/src/restaurant_backend/
|-- api/routes/vision.py                 Endpoints de Gestión y dispositivos
|-- services/vision.py                   Eventos y estado de atención
|-- services/vision_device.py            Tokens, ingesta y deduplicación
'-- vision/                             Adaptadores/reglas del backend

services/vision/
|-- analizar.py                         Seguimiento SAM 2.1 con anotaciones manuales
|-- bridge.py                           Registro, configuración y envío con cola/reintentos
|-- mesa.py                             Estado/reglas de la demo del analizador
|-- video.py                            Salida anotada de video
|-- demo.json                           Configuración de ejemplo del analizador
|-- README.md                           Ejecución e integración
'-- HANDOFF.md                          Estado y límites para retomar
```

El analizador requiere su entorno SAM/pesos; `npm run setup` no instala ni valida por sí mismo ese entorno de inferencia. Ver [services/vision/README.md](../../services/vision/README.md) y [HANDOFF.md](../../services/vision/HANDOFF.md).

Los controles de la pantalla Visión siguen siendo una **simulación guiada**. El puente puede enviar eventos del analizador a la API sin subir imágenes. Ni ese transporte ni el diorama prueban que ya exista identificación automática de meseros/platillos, captura RTSP/webcam o reconstrucción automática del salón.

### 7.2 Simulación funcional de Gestión

```text
apps/gestion/simulation/
|-- fixtures.json                   Restaurante, usuarios y datos operativos de ejemplo
|-- recorrido.json                  Guía de las secciones actuales
|-- profile.mjs                     Variables, puertos y base SQLite aislados
'-- playwright.config.mjs           Perfil de pruebas de esa simulación

scripts/start-simulation.mjs        Migra, carga datos e inicia el perfil aislado

services/src/restaurant_backend/modules/simulation/
'-- seed.py                         Valida destino y carga fixtures explícitamente
```

Guía operativa: [simulacion-gestion.md](../simulacion-gestion.md). El entorno de simulación no debe usar la base normal o una remota. Repetir la carga no restablece las modificaciones de un restaurante ya creado; usar el flujo de base nueva documentado cuando se necesite empezar otro ejercicio.

La opción `npm run simulation -- --visual` crea una base nueva con `apps/gestion/simulation/visual-service.json`, cargada por `modules/simulation/visual_demo.py`. Añade ejemplos de comida, espera y recogida manuales; no los inyecta en una base existente ni los presenta como detección real. Ver la [guía de simulación](../simulacion-gestion.md).

<a id="8-configuracion-arranque-y-pruebas"></a>

## 8. Configuración, arranque y pruebas

### 8.1 Qué configura cada archivo

| Ubicación                                                                                                                  | Uso                                                                      |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [package.json](../../package.json)                                                                                         | Comandos conjuntos y herramientas Node de la raíz.                       |
| [apps/gestion/package.json](../../apps/gestion/package.json), [apps/publica/package.json](../../apps/publica/package.json) | Dependencias/scripts de cada aplicación.                                 |
| [services/pyproject.toml](../../services/pyproject.toml), [uv.lock](../../services/uv.lock)                                | Dependencias Python, pytest, Ruff y empaquetado.                         |
| [scripts/start-platform.mjs](../../scripts/start-platform.mjs)                                                             | Inicia API y ambas apps, en desarrollo o tras compilar.                  |
| [scripts/processes.mjs](../../scripts/processes.mjs)                                                                       | Intérprete Python, procesos propios, espera de disponibilidad y cierre.  |
| [apps/gestion/.env.example](../../apps/gestion/.env.example)                                                               | `NEXT_PUBLIC_BETA_API` y origen público.                                 |
| [apps/publica/.env.example](../../apps/publica/.env.example)                                                               | API desde navegador y `BETA_API_URL` desde servidor, orígenes.           |
| [services/.env.example](../../services/.env.example)                                                                       | Base, CORS, origen público y duración de sesión; valores de ejemplo.     |
| [core/config.py](../../services/src/restaurant_backend/core/config.py)                                                     | Valores por defecto y validación de las variables backend.               |
| [next.config.ts de Gestión](../../apps/gestion/next.config.ts) / [Pública](../../apps/publica/next.config.ts)              | Configuración Next y separación de compilaciones.                        |
| [.gitignore](../../.gitignore)                                                                                             | Excluye secretos, SQL, dependencias, cachés, resultados y compilaciones. |

Los valores `NEXT_PUBLIC_*` llegan al navegador; no son un almacén de secretos. Un cambio de origen/API puede requerir recompilar el frontend. Los scripts ajustan variables según el perfil.

<a id="perfiles"></a>

### 8.2 Perfiles aislados

| Perfil            | API   | Gestión | Pública | SQL / compilación                                                           |
| ----------------- | ----- | ------- | ------- | --------------------------------------------------------------------------- |
| Normal local      | 3150  | 5174    | 5175    | Por defecto `services/data/beta.sqlite`; `.next` por app.                   |
| Simulación manual | 3151  | 5184    | 5185    | `gestion-simulation.sqlite` o archivo nuevo con sufijo; `.next-simulation`. |
| E2E normal        | 13150 | 15174   | 15175   | SQLite temporal aislado; `.next-e2e`.                                       |
| E2E simulación    | 13151 | 15184   | 15185   | Otra base de simulación nueva; `.next-simulation-qa`.                       |

Todas las bases locales de estos perfiles quedan en `services/data/`, ignoradas por Git. La base normal puede variar si se configura `DATABASE_URL`. Las pruebas no deben reutilizar la base de la sesión manual.

### 8.3 Comandos habituales, desde la raíz

| Comando                                 | Qué hace                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run setup`                         | Instala dependencias, migra SQL y carga Casa Demo. Solo en el destino local/de desarrollo previsto. |
| `npm run dev`                           | API y apps con desarrollo/recarga.                                                                  |
| `npm start`                             | Compila ambas apps y luego inicia la plataforma normal.                                             |
| `npm run simulation`                    | Prepara y abre la simulación aislada.                                                               |
| `npm run simulation:prepare`            | Prepara su base sin iniciar las apps.                                                               |
| `npm run typecheck`, `npm run lint`     | Tipos de ambas apps; lint de apps y Python.                                                         |
| `npm test`                              | Pruebas Node seleccionadas y pytest del backend.                                                    |
| `npm run test:e2e`                      | Compila y prueba el flujo integrado en navegador, perfil E2E normal.                                |
| `npm run test:simulation`               | Pruebas de navegador del recorrido de simulación aislado.                                           |
| `npm run build`, `npm run format:check` | Compilación de ambas apps y formato del repositorio.                                                |

Requisitos/solución del lanzador Python en Windows: [docs/README.md](../README.md). No reinstalar Next con sus servidores manteniendo archivos de dependencias abiertos. No detener procesos ajenos para resolver un bloqueo.

<a id="mapa-pruebas"></a>

### 8.4 Dónde están las pruebas

```text
tests/
|-- architecture.test.js         Separación de proyectos y conservación de recursos
|-- api-client.test.js           Cliente HTTP
|-- floor-clock.test.js          Reloj/tiempos
|-- floor-signals.test.js        Prioridades y lógica visual pura de Mesas
|-- simulation.test.js          Perfil/cargador de simulación
|-- gestion-floor.spec.js       Plano, selección, fallos y presupuesto de render
'-- simulation-flow.e2e.js      Recorrido integrado de simulación

services/tests/                 API, permisos, negocio, SQL, migraciones y módulos
services/vision/test_*.py       Analizador/puente y su integración
contracts/test_contracts.py    Contrato objetivo compartido
contracts/test_beta_bridge_contracts.py   Compatibilidad del puente beta

playwright.config.js           Perfil E2E normal
scripts/run-e2e.mjs             Orquestación de sus compilaciones y navegador
scripts/test-beta-server.mjs    Backend/base aislados para E2E
test-results/                  Evidencia generada, no versionada
```

El árbol selecciona ejemplos; hay más pruebas en esas carpetas. `npm test` no significa ejecutar automáticamente todas las suites de visión, contratos y navegador. Sus instrucciones están en [servicios](../services.md), [visión](../../services/vision/README.md), [contratos](../../contracts/README.md) y el [package.json](../../package.json).

<a id="9-cambios-y-mantenimiento"></a>

## 9. Dónde hacer un cambio y cómo mantener este mapa

### Si solo cambia una pantalla

1. Localizar su componente en el [índice de Gestión](#pantallas-gestion) o en las rutas de Pública.
2. Modificar componentes de esa feature y CSS con alcance limitado.
3. Reutilizar el cliente HTTP y los controles compartidos. No replicar permisos ni reglas contables en la interfaz.
4. Verificar tipos, lint y recorrido afectado; revisar móvil/tablet/escritorio si cambia el diseño.

### Si se añade un dato persistente o una funcionalidad completa

Seguir esta ruta, no solo agregar un input:

```text
Modelo SQL + nueva migración
'-- Schema de entrada y reglas de negocio
    '-- Ruta API + serialización/DTO de salida
        '-- Tipos/cliente/hook de frontend
            '-- Pantalla y estados de carga/error/permisos
                '-- Pruebas + fixtures necesarios + documentación
```

En Backend, aislar extensiones de Mesas en `modules/floor/` sin crear otro servidor o entorno Python. Para otras áreas, acordar el módulo responsable antes de mover archivos de compañeros. Los archivos compartidos (modelos generales, rutas registradas, esquemas y migraciones) requieren coordinación.

No tomar `simulation/fixtures.json` como modelo de producción ni usar un cambio de seed para sustituir una migración.

### Búsquedas útiles sin modificar nada

Desde la raíz, con ripgrep instalado:

```powershell
rg --files apps/gestion/src/features
rg -n "class Table|class Product|__tablename__" services/src/restaurant_backend
rg -n "floor-layout|floor-visits|floor-state" apps/gestion/src services/src
rg -n "DATABASE_URL|database_url" services/src scripts apps/gestion/simulation
```

Actualizar este mapa cuando se cree/mueva una feature, modelo, ruta, perfil o punto de entrada. Mantener:

- El índice rápido enlazado al archivo responsable, no a una ubicación aproximada.
- Los árboles sin `node_modules`, `.venv`, compilaciones ni datos personales.
- La distinción **implementado / en revisión / planificado**.
- Los planes y el avance en sus documentos; este archivo explica la arquitectura, no reemplaza el tablero de tareas.

<a id="10-limites-y-documentacion"></a>

## 10. Límites actuales y documentación relacionada

No interpretar este mapa como una declaración de que toda la aplicación está terminada:

- Inventario y las ampliaciones de fases 03–21 siguen en [Tasks gestion.md](<../Tasks gestion.md>).
- Cobros y correo son demo; no hay garantía de pago real ni envío por un proveedor externo.
- El conteo/avance de comida del diorama es declarado; SAM/DINO no está identificando automáticamente platos, emociones o la distribución física del restaurante.
- Captura en vivo, reconocimiento automático de roles y reconstrucción del salón siguen pendientes. La entrega por unidades de platillo/extra se registra manualmente desde Cocina/Pedidos; no se deduce de la cámara.
- PostgreSQL real y las plataformas finales de despliegue no se consideran validados por la beta local.
- La validación automatizada del 3D no certifica FPS en hardware físico ni aceptación estética o ahorro de tiempo con usuarios reales.

| Necesito más detalle sobre…      | Documento                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| Instalar, arrancar y colaborar   | [README técnico](../README.md)                                                                   |
| Uso y alcance de Gestión         | [gestion.md](../gestion.md)                                                                      |
| Web pública                      | [publica.md](../publica.md)                                                                      |
| Proyecto Python                  | [services.md](../services.md)                                                                    |
| Límites entre los tres proyectos | [arquitectura/frontends.md](frontends.md)                                                        |
| Contrato del plano y visitas     | [arquitectura/mesas-plano.md](mesas-plano.md)                                                    |
| Simulación precargada            | [simulacion-gestion.md](../simulacion-gestion.md)                                                |
| Compatibilidad de APIs           | [contratos.md](../contratos.md)                                                                  |
| Plan de Brandon y avance         | [plan-gestion-brandon.md](../plan-gestion-brandon.md), [Tasks gestion.md](<../Tasks gestion.md>) |
| Retomar trabajo pendiente        | [PENDIENTES.txt](../PENDIENTES.txt) y el registro actual de tareas                               |
