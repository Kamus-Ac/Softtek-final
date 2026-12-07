# Hosting de la demo

Guía para publicar la demo: **Pública** (directorio, fichas y la landing `/business`) en Vercel, la **API** FastAPI en Railway y **PostgreSQL en Neon**. **Gestión se ejecuta en local**, en el equipo de cada restaurante, y se conecta a la API publicada. Si es tu primera vez con Neon, Railway o Vercel, sigue [la guía paso a paso](hosting-paso-a-paso.md). El detalle completo (variables, seguridad, rollback) está en [deployment.md](deployment.md) y [postgresql-neon.md](postgresql-neon.md). Precios y límites consultados el 7 de diciembre de 2026.

## Qué va dónde

| Pieza                                  | Dónde                                                         | Por qué                                                                                       |
| -------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Pública y `/business` (`apps/publica`) | Vercel, un proyecto                                           | Next.js con SSR. `/business` es una ruta de Pública. Necesita los archivos de `apps/gestion`. |
| Gestión (`apps/gestion`)               | **Local**, en el equipo de cada restaurante                   | Cada restaurante usa su propia app de Gestión contra la API publicada.                        |
| API (`services/`)                      | **Railway** con [services/Dockerfile](../services/Dockerfile) | Proceso continuo con WebSocket (`/ws`) y disco para grabaciones. Vercel no sirve para esto.   |
| PostgreSQL                             | **Neon** (ya migrado y aprovisionado, DEP-07)                 | Conexión pooled con `zomak_app` para la API y directa con `zomak_owner` para migrar.          |
| Visión (cámara, SAM)                   | Equipo local                                                  | Envía cuadros y grabaciones a la API pública por HTTPS.                                       |

La base vive en Neon. **No añadas PostgreSQL de Railway ni de Render**: el backend solo recibe la cadena de conexión de Neon.

### Recomendación de backend

- **Railway (recomendado).** El plan Free da 5 USD de uso al mes sin tarjeta y volúmenes de hasta 0,5 GB. Hobby cuesta 5 USD al mes (incluye 5 USD de uso) y admite volúmenes de 5 GB. No duerme la API, soporta WebSocket y permite volumen persistente para las grabaciones. [Planes](https://docs.railway.com/pricing/plans) · [Volúmenes](https://docs.railway.com/volumes)
- **Render Free (alternativa sin costo).** La API se duerme tras 15 minutos sin tráfico y tarda alrededor de un minuto en despertar. No tiene disco persistente, así que **las grabaciones se pierden** en cada reinicio o despliegue. [Render Free](https://render.com/docs/free)

## Orden de despliegue

1. **Neon**: respaldo, migraciones hasta `head` y permisos para `zomak_app`.
2. **Railway**: la API, para tener su URL HTTPS.
3. **Vercel**: Pública con la URL de la API.
4. **Railway** otra vez: `PUBLIC_ORIGIN` y `CORS_ORIGINS` con la URL final de Pública, y redeplegar.
5. **Gestión local** en cada equipo, apuntando a la API.

Las variables `NEXT_PUBLIC_*` se fijan al compilar. Si cambia la URL de la API, hay que **recompilar** Pública (redeplegar en Vercel) y Gestión (en cada equipo).

## 1. Neon: respaldo y migraciones

Según [postgresql-neon.md](postgresql-neon.md), Neon Testing y Production están en `0007_restaurant_owner`, y `develop` llega a `inventory_0017` (mesas, pedidos, cuentas, pagos, Cocina e inventario). La API nueva no funciona bien hasta aplicarlas. Hazlo primero en **Testing** y, si todo va bien, repite en **Production**.

1. **Respaldo.** Sigue [Crear y verificar un respaldo](postgresql-neon.md#crear-y-verificar-un-respaldo) con la conexión directa del entorno. No sigas si `pg_dump` o `pg_restore --list` fallan.
2. **Migrar.** Desde `services/`, con la conexión **directa** (host sin `-pooler`) de `zomak_owner` en Production, o de `neondb_owner` en Testing, y el prefijo `postgresql+psycopg://`:

   ```powershell
   $env:DATABASE_URL = Read-Host 'Conexión directa de Neon (postgresql+psycopg://…)'
   uv run --locked --no-sync alembic current   # debe decir 0007_restaurant_owner
   uv run --locked --no-sync alembic upgrade head
   uv run --locked --no-sync alembic current   # debe decir inventory_0017 (head)
   uv run --locked --no-sync alembic check
   Remove-Item Env:DATABASE_URL
   ```

3. **Permisos (solo Production).** Conectado como `zomak_owner`, vuelve a ejecutar el bloque SQL de [Rol de aplicación de Production](postgresql-neon.md#rol-de-aplicación-de-production). Es repetible y da a `zomak_app` acceso a las tablas y secuencias nuevas. Después verifica con las consultas de auditoría de esa misma sección. Sin estos permisos la API falla en las funciones nuevas.

Si algo falla, detente y restaura el respaldo en una base nueva antes de tocar Production.

## 2. API en Railway

1. **New Project → Deploy from GitHub repo →** `Kamus-Ac/Softtek-final`.
2. En el servicio, **Settings**:
   - **Root Directory**: `/services`
   - **Railway Config File**: `/services/railway.json` (Railway no lo busca dentro del Root Directory). Fija build por Dockerfile, health check en `/ready` y una sola réplica.
   - **Branch**: `develop` para la demo, o `main` cuando se fusione.
   - **Networking → Generate Domain**. Esa es la URL de la API, por ejemplo `https://zomak-api.up.railway.app`.
3. **Volumen** (para grabaciones): **Add Volume**, montado en `/data`, y la variable `RAILWAY_RUN_UID=0`, porque Railway monta el volumen como root y la imagen usa un usuario sin privilegios.
4. **Variables**:

| Variable                     | Valor                                                                                                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | Neon Console → **Connect** → rol `zomak_app`, **Connection pooling activado** (host con `-pooler`). Cambia el prefijo `postgresql://` por `postgresql+psycopg://…?sslmode=require&channel_binding=require` |
| `PUBLIC_ORIGIN`              | URL de Pública, por ejemplo `https://zomak-publica.vercel.app`                                                                                                                                             |
| `CORS_ORIGINS`               | `["https://zomak-publica.vercel.app","http://127.0.0.1:5174","http://localhost:5174"]`: Pública y la Gestión local. Orígenes exactos, sin barra final.                                                     |
| `RECORDINGS_MAX_GB`          | `0.4` con el volumen Free de 0,5 GB, o `4` con 5 GB en Hobby                                                                                                                                               |
| `RECORDINGS_RETENTION_HOURS` | `24`                                                                                                                                                                                                       |
| `ZOMAK_AI_ENABLED`           | `false` (o `true` con `GEMINI_API_KEY` si se autoriza)                                                                                                                                                     |
| `RAILWAY_RUN_UID`            | `0` si hay volumen                                                                                                                                                                                         |

Alternativa al paso 1 manual: define temporalmente `MIGRATION_DATABASE_URL` (directa de `zomak_owner`) y `APP_DATABASE_ROLE=zomak_app`. Al arrancar, la imagen migra y concede los permisos con el mismo bloque de [postgresql-neon.md](postgresql-neon.md#rol-de-aplicación-de-production). Después quita ambas variables. Es el camino de [la guía paso a paso](hosting-paso-a-paso.md). `ENVIRONMENT=production` y `RECORDINGS_DIRECTORY=/data/recordings` ya vienen en la imagen y `PORT` lo pone Railway. Hasta tener la URL de Vercel, usa un valor provisional `https://…` en `PUBLIC_ORIGIN` y en `CORS_ORIGINS`: la API exige que existan.

5. Comprueba `https://<api>/health` y `https://<api>/ready` (deben responder `200`).

**Por qué `http://127.0.0.1:5174` en CORS.** Gestión se abre en el navegador de cada equipo en ese origen. La API acepta solo los orígenes de la lista, tanto en REST como en el WebSocket `/ws`. Si un restaurante usa otro puerto, añade su origen exacto.

### Render como alternativa

**New → Web Service →** el repositorio, **Root Directory** `services`, runtime **Docker**, **Health Check Path** `/ready`. Mismas variables, sin volumen ni `RAILWAY_RUN_UID`. Las grabaciones quedan en disco efímero.

## 3. Pública en Vercel

Kamus-Ac debe importar el repositorio (Vercel exige al propietario para cuentas personales). Crea **un proyecto** para Pública; `/business` forma parte de él. La tabla completa está en [deployment.md](deployment.md#dep-06--dos-proyectos-nextjs-en-vercel); ignora la columna de Gestión.

| Ajuste                                     | Valor                  |
| ------------------------------------------ | ---------------------- |
| Root Directory                             | `apps/publica`         |
| Framework Preset                           | Next.js                |
| Node.js                                    | `24.x`                 |
| Install Command                            | `npm ci --include=dev` |
| Build Command                              | `npm run build`        |
| Include files outside the root directory   | **Activado**           |
| Skip deployments when there are no changes | **Desactivado**        |

Variables (todas obligatorias en el build de Vercel; sin barra final):

| Variable                     | Valor                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_BETA_API`       | URL de la API                                                                              |
| `BETA_API_URL`               | URL de la API                                                                              |
| `PUBLIC_ORIGIN`              | URL de Pública                                                                             |
| `NEXT_PUBLIC_GESTION_ORIGIN` | `http://127.0.0.1:5174`: el botón «Gestionar restaurante» abre la Gestión local del equipo |

No definas `RESTAURANT_E2E` ni `RESTAURANT_SIMULATION`. Tras el primer deploy, vuelve a Railway, pon la URL definitiva en `PUBLIC_ORIGIN` y `CORS_ORIGINS` y redeplega la API.

## 4. Gestión local en cada restaurante

Requisitos: Node 24 y un clon del repositorio. Desde la raíz, en PowerShell:

1. Crea o edita `apps/gestion/.env.local`:

   ```dotenv
   NEXT_PUBLIC_BETA_API=https://<api>
   NEXT_PUBLIC_PUBLIC_ORIGIN=https://<publica>
   ```

2. Compila y arranca en modo producción. No uses `npm run dev`, que activa los datos y ayudas de la demo local:

   ```powershell
   npm.cmd --prefix apps/gestion ci --include=dev
   npm.cmd --prefix apps/gestion run build
   npm.cmd --prefix apps/gestion start
   ```

3. Abre `http://127.0.0.1:5174` e inicia sesión con la cuenta del restaurante. Ese equipo no necesita la API local ni Docker.

Cada vez que cambie la URL de la API o se actualice el código, repite el paso 2. El navegador trata `127.0.0.1` como contexto seguro, así que la PWA y el WebSocket (`wss://<api>/ws`) funcionan.

## 5. Comprobar

- Pública: directorio, ficha de restaurante, `/business`, `/sitemap.xml` y una reserva con datos ficticios.
- Gestión local: login, Mesas y el indicador En vivo (WebSocket). Reinicia la API y verifica que reconecta. DevTools sin errores CORS.
- Visión local apuntando a la API pública: `--api https://<api>` y el token de dispositivo en `BETA_VISION_TOKEN` ([services/vision/README.md](../services/vision/README.md)).

## Probar la imagen en local

Desde la raíz, con PostgreSQL de Compose levantado (`docker compose up -d --wait postgres`):

```powershell
docker build -t zomak-api services
docker run --rm -p 8080:8080 -e PORT=8080 `
  -e DATABASE_URL='postgresql+psycopg://zomak_dev:<contraseña>@host.docker.internal:5433/zomak_dev' `
  -e MIGRATION_DATABASE_URL='postgresql+psycopg://zomak_dev:<contraseña>@host.docker.internal:5433/zomak_dev' `
  -e PUBLIC_ORIGIN=http://127.0.0.1:5175 `
  -e CORS_ORIGINS='["http://127.0.0.1:5174","http://127.0.0.1:5175"]' `
  zomak-api
```

Luego abre `http://127.0.0.1:8080/ready`. La CI construye esta imagen y la arranca contra PostgreSQL en cada PR.

## Límites a tener en cuenta

- **Una réplica.** WebSocket, límites de peticiones y el último cuadro de visión viven en memoria. No escales a más instancias.
- **Grabaciones.** Se guardan en el volumen y se purgan por retención y por `RECORDINGS_MAX_GB`. Sin volumen se pierden al reiniciar.
- **Secretos.** Solo en las variables del proveedor. Nada de URLs de base ni claves en Vercel ni en Git.
