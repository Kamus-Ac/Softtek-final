# Restaurant Platform

Plataforma para conectar la operación de un restaurante con su página digital y el monitoreo de atención en mesas.

El personal administra mesas, menú, equipo, pedidos y cocina desde una aplicación de gestión. Los comensales descubren restaurantes, consultan sus menús y reservan desde la web pública. Cada restaurante puede diseñar y publicar su página con GrapesJS; el backend mantiene la información operativa y distribuye las actualizaciones en tiempo real.

## Tres partes, un mismo flujo

- **Gestión:** aplicación React/Next.js para gerentes, meseros, cocina y administración de la plataforma.
- **Web pública:** aplicación React/Next.js con directorio y fichas renderizados en servidor, reservas y cuentas de clientes.
- **Servicios:** proyecto Python con FastAPI, SQLAlchemy, migraciones Alembic, autenticación, reglas de negocio, WebSocket y módulo de visión local.

Las aplicaciones están en apps/gestion y apps/publica. El backend está en services. Cada proyecto tiene sus propias dependencias, configuración y comprobaciones.

## Qué permite probar la beta (demo ejecutable)

La **demo ejecutable** corre desde la raíz del monorepo con PostgreSQL local (Docker Compose) siguiendo la [guía de incorporación](docs/team-onboarding.md) y [preparación de la demo](docs/beta.md#preparar-la-base-de-la-demo-postgresql). `npm run setup` queda para una demo SQLite desechable. Ambos caminos levantan con `npm run dev` o `npm start`:
- **Gestión (`apps/gestion`, puerto 5174):** React/Next.js + GrapesJS para gerentes, meseros, cocina y plataforma.
- **Web pública (`apps/publica`, puerto 5175):** React/Next.js SSR conectada directamente a la API FastAPI (directorio, fichas publicadas, disponibilidad, reservas y cuenta de clientes).
- **Backend (`services`, puerto 3150):** FastAPI + SQLAlchemy + Alembic + WebSocket + puente de dispositivos de visión (`/api/restaurants/{rid}/vision/devices`, `/vision/config`, `/vision/ingest`).
- **Analizador y puente de visión (`services/vision`):** analizador SAM 2.1 anotado (`analizar.py`) y cliente/cola persistente (`bridge.py`) para enviar alertas a la API FastAPI.

Flujos cubiertos: configurar un restaurante y su equipo; publicar su página digital (borradores separados de la versión pública); recibir, consultar y cancelar reservas (con protección de concurrencia); tomar pedidos y seguirlos en cocina; registrar entrega, cuenta y cobro de prueba; calibrar zonas de mesas; revisar alertas, reportes, reconexión WebSocket y último plano sin conexión.

## Componentes separados y limitaciones vigentes

- **Contratos (`/api` beta vs `/api/v1` compartido):** la API ejecutable expone `/api` y `/public` (OpenAPI en `http://127.0.0.1:3150/openapi.json` y esquema del puente en [docs/contracts/vision-ingest.schema.json](docs/contracts/vision-ingest.schema.json)). Los archivos en `contracts/` definen el contrato objetivo `/api/v1` (UUID + JWT) que todavía requiere convergencia formal antes de sustituir la interfaz beta.
- **Visión e inferencia real:** el puente de transporte, deduplicación, reintentos y revocación está integrado y probado; sin embargo, la captura de cámara en vivo (webcam/RTSP), la identificación automática de roles (DINO/personal) y la validación de inferencia real con SAM 2.1 sobre un clip largo (>15–90 s) siguen pendientes.
- **Servicios simulados en demo:** el correo se guarda en bandeja de demostración y el cobro es un registro operativo de prueba, sin pagos reales. `DATABASE_URL` selecciona PostgreSQL local (Compose, puerto 5433) o Neon; si se omite, FastAPI usa SQLite (`services/data/beta.sqlite`).

## Documentación

Las instrucciones para instalar, ejecutar, probar y trabajar por separado están en [docs/README.md](docs/README.md). Los planes y acuerdos técnicos también se conservan en docs. Los contratos compartidos del equipo permanecen en contracts.

Para encontrar rápidamente cada parte del código, consulta el [mapa de arquitectura](docs/arquitectura/arquitectura-proyecto.md).
