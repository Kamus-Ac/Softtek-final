# Hosting de la demo

Guía para publicar la demo: **Pública** (directorio, fichas y la landing `/business`) y **Gestión** en Vercel, la **API** FastAPI en Railway y **PostgreSQL en Neon**. Cada restaurante entra con sus propias cuentas ([Cuentas por restaurante](#4-cuentas-por-restaurante)). Si es tu primera vez con Neon, Railway o Vercel, sigue [la guía paso a paso](hosting-paso-a-paso.md). El detalle completo (variables, seguridad, rollback) está en [deployment.md](deployment.md) y [postgresql-neon.md](postgresql-neon.md). Precios y límites consultados el 7 de diciembre de 2026.

## Qué va dónde

| Pieza                                  | Dónde                                                         | Por qué                                                                                       |
| -------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Pública y `/business` (`apps/publica`) | Vercel, un proyecto                                           | Next.js con SSR. `/business` es una ruta de Pública. Necesita los archivos de `apps/gestion`. |
| Gestión (`apps/gestion`)               | Vercel, otro proyecto                                         | Una sola Gestión para todos; cada cuenta solo ve su restaurante.                              |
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
3. **Vercel**: Pública y Gestión con la URL de la API.
4. **Railway** otra vez: `PUBLIC_ORIGIN` y `CORS_ORIGINS` con las URLs finales de Pública y Gestión, y redeplegar.
5. **Cuentas**: un propietario por restaurante, y él crea a su equipo.

Las variables `NEXT_PUBLIC_*` se fijan al compilar. Si cambia la URL de la API, hay que **redeplegar** Pública y Gestión en Vercel.

## 1. Neon: respaldo y migraciones

**Hecho el 7 de diciembre de 2026:** Testing y Production están en `inventory_0017`, con snapshot previo y permisos de `zomak_app` ([inventario](postgresql-neon.md#inventario-y-evidencia-de-cierre)). Repite este procedimiento solo cuando lleguen migraciones nuevas.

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
   - **Branch**: `main`, la rama de hosting. Fusiona antes `develop` en `main`.
   - **Networking → Generate Domain**. Esa es la URL de la API, por ejemplo `https://zomak-api.up.railway.app`.
3. **Volumen** (para grabaciones): **Add Volume**, montado en `/data`, y la variable `RAILWAY_RUN_UID=0`, porque Railway monta el volumen como root y la imagen usa un usuario sin privilegios.
4. **Variables**:

| Variable                     | Valor                                                                                                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | Neon Console → **Connect** → rol `zomak_app`, **Connection pooling activado** (host con `-pooler`). Cambia el prefijo `postgresql://` por `postgresql+psycopg://…?sslmode=require&channel_binding=require` |
| `PUBLIC_ORIGIN`              | URL de Pública, por ejemplo `https://zomak-publica.vercel.app`                                                                                                                                             |
| `CORS_ORIGINS`               | `["https://zomak-publica.vercel.app","https://zomak-gestion.vercel.app"]`: Pública y Gestión. Orígenes exactos, sin barra final.                                                                           |
| `RECORDINGS_MAX_GB`          | `0.4` con el volumen Free de 0,5 GB, o `4` con 5 GB en Hobby                                                                                                                                               |
| `RECORDINGS_RETENTION_HOURS` | `24`                                                                                                                                                                                                       |
| `ZOMAK_AI_ENABLED`           | `false` (o `true` con `GEMINI_API_KEY` si se autoriza)                                                                                                                                                     |
| `RAILWAY_RUN_UID`            | `0` si hay volumen                                                                                                                                                                                         |

Alternativa al paso 1 manual: define temporalmente `MIGRATION_DATABASE_URL` (directa de `zomak_owner`) y `APP_DATABASE_ROLE=zomak_app`. Al arrancar, la imagen migra y concede los permisos con el mismo bloque de [postgresql-neon.md](postgresql-neon.md#rol-de-aplicación-de-production). Después quita ambas variables. Es el camino de [la guía paso a paso](hosting-paso-a-paso.md). `ENVIRONMENT=production` y `RECORDINGS_DIRECTORY=/data/recordings` ya vienen en la imagen y `PORT` lo pone Railway. Hasta tener la URL de Vercel, usa un valor provisional `https://…` en `PUBLIC_ORIGIN` y en `CORS_ORIGINS`: la API exige que existan.

5. Comprueba `https://<api>/health` y `https://<api>/ready` (deben responder `200`).

**CORS.** La API acepta solo los orígenes de la lista, tanto en REST como en el WebSocket `/ws`. Si cambias el dominio de Vercel o añades uno propio, actualiza la lista.

### Render como alternativa

**New → Web Service →** el repositorio, **Root Directory** `services`, runtime **Docker**, **Health Check Path** `/ready`. Mismas variables, sin volumen ni `RAILWAY_RUN_UID`. Las grabaciones quedan en disco efímero.

## 3. Pública y Gestión en Vercel

Kamus-Ac debe importar el repositorio (Vercel exige al propietario para cuentas personales). Crea **dos proyectos** desde el mismo repositorio; `/business` forma parte de Pública. Tabla completa en [deployment.md](deployment.md#dep-06--dos-proyectos-nextjs-en-vercel).

| Ajuste                                     | Gestión                | Pública                |
| ------------------------------------------ | ---------------------- | ---------------------- |
| Project Name                               | `zomak-gestion`        | `zomak-publica`        |
| Root Directory                             | `apps/gestion`         | `apps/publica`         |
| Framework Preset                           | Next.js                | Next.js                |
| Node.js                                    | `24.x`                 | `24.x`                 |
| Install Command                            | `npm ci --include=dev` | `npm ci --include=dev` |
| Include files outside the root directory   | Activado               | **Activado**           |
| Skip deployments when there are no changes | Desactivado            | **Desactivado**        |

Variables (todas obligatorias en el build de Vercel; HTTPS y sin barra final):

| Proyecto | Variable                     | Valor          |
| -------- | ---------------------------- | -------------- |
| Gestión  | `NEXT_PUBLIC_BETA_API`       | URL de la API  |
| Gestión  | `NEXT_PUBLIC_PUBLIC_ORIGIN`  | URL de Pública |
| Pública  | `NEXT_PUBLIC_BETA_API`       | URL de la API  |
| Pública  | `BETA_API_URL`               | URL de la API  |
| Pública  | `PUBLIC_ORIGIN`              | URL de Pública |
| Pública  | `NEXT_PUBLIC_GESTION_ORIGIN` | URL de Gestión |

No definas `RESTAURANT_E2E` ni `RESTAURANT_SIMULATION`. En Vercel, Gestión no muestra las ayudas ni credenciales de la demo local. Tras el primer deploy, vuelve a Railway, pon las URLs definitivas en `PUBLIC_ORIGIN` y `CORS_ORIGINS` y redeplega la API.

## 4. Cuentas por restaurante

Hay una sola Gestión, pero cada cuenta pertenece a **un** restaurante y la API solo le deja ver y modificar ese restaurante ([cómo está aislado](#aislamiento-entre-restaurantes)).

1. Entra a Gestión con el **administrador de plataforma** que ya existe en Neon Production (lo creó quien hizo DEP-07 con `bootstrap-admin`).
2. **Restaurantes → + Restaurante** para cada restaurante real (nombre, slug y ciudad).
3. En ese restaurante, **Administrar → Equipo → + Usuario**, rol **Propietario**, con el correo y una contraseña propios del dueño. Un correo solo puede pertenecer a una cuenta.
4. Entrega al dueño la URL de Gestión y sus datos. Él entra y crea desde **Equipo** a sus gerentes, meseros y cocina. Un gerente solo puede crear meseros y cocina.

El administrador de plataforma ve todos los restaurantes; úsalo solo para dar de alta restaurantes y propietarios.

### Aislamiento entre restaurantes

- Cada usuario tiene un único `restaurantId` y un rol (`owner`, `gerente`, `mesero`, `cocina`). Todas las rutas `/api/restaurants/{rid}/…` comprueban que el `rid` sea el de la sesión, salvo para el administrador de plataforma; si no, responden `403`.
- Las consultas filtran por `restaurant_id`, así que un id de mesa, producto, pedido o visita de otro restaurante responde `404` aunque se use dentro del restaurante propio.
- El WebSocket `/ws` valida el origen, la sesión y el restaurante antes de enviar avisos.
- `GET /api/restaurants` y `GET /api/auth/me` solo devuelven el restaurante propio.
- [services/tests/test_tenant_isolation.py](../services/tests/test_tenant_isolation.py) recorre las 80 operaciones con `{rid}` con cada rol de otro restaurante y sin sesión, y comprueba que ninguna responda con éxito.

Límites actuales: una cuenta no puede pertenecer a varios restaurantes (una cadena necesita una cuenta por sucursal); las sesiones se guardan en `localStorage`; todos los restaurantes comparten la misma base y se separan por `restaurant_id`, no por base o esquema.

## 5. Comprobar

- Pública: directorio, ficha de restaurante, `/business`, `/sitemap.xml` y una reserva con datos ficticios.
- Gestión: login de un propietario, Mesas y el indicador En vivo (WebSocket). Con otro propietario, comprueba que no ve el primer restaurante. Reinicia la API y verifica que reconecta. DevTools sin errores CORS.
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
