# Hosting de la demo

Guía corta para publicar la demo: Gestión y Pública en Vercel, la API FastAPI en Railway y PostgreSQL en Neon. El detalle completo (variables, seguridad, rollback) está en [deployment.md](deployment.md) y [postgresql-neon.md](postgresql-neon.md). Precios y límites consultados el 7 de diciembre de 2026.

## Qué va dónde

| Pieza                    | Dónde                                                         | Por qué                                                                                     |
| ------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Gestión (`apps/gestion`) | Vercel, proyecto propio                                       | Next.js. Ya preparado, sin `vercel.json`.                                                   |
| Pública (`apps/publica`) | Vercel, proyecto propio                                       | Next.js con SSR. Necesita los archivos de `apps/gestion`.                                   |
| API (`services/`)        | **Railway** con [services/Dockerfile](../services/Dockerfile) | Proceso continuo con WebSocket (`/ws`) y disco para grabaciones. Vercel no sirve para esto. |
| PostgreSQL               | **Neon** (ya migrado y aprovisionado, DEP-07)                 | Conexión pooled con `zomak_app` para la API y directa con `zomak_owner` para migrar.        |
| Visión (cámara, SAM)     | Equipo local                                                  | Envía cuadros y grabaciones a la API pública por HTTPS.                                     |

### Recomendación de backend

- **Railway (recomendado).** El plan Free da 5 USD de uso al mes sin tarjeta y volúmenes de hasta 0,5 GB. Hobby cuesta 5 USD al mes (incluye 5 USD de uso) y admite volúmenes de 5 GB. No duerme la API, soporta WebSocket y permite volumen persistente para las grabaciones. [Planes](https://docs.railway.com/pricing/plans) · [Volúmenes](https://docs.railway.com/volumes)
- **Render Free (alternativa sin costo).** La API se duerme tras 15 minutos sin tráfico y tarda alrededor de un minuto en despertar. No tiene disco persistente, así que **las grabaciones se pierden** en cada reinicio o despliegue. Sirve para enseñar Gestión y Pública, no para la parte de grabaciones. [Render Free](https://render.com/docs/free)

La base vive en Neon. **No añadas PostgreSQL de Railway ni de Render**: el backend solo recibe la cadena de conexión de Neon. Roles, permisos y respaldos están en [postgresql-neon.md](postgresql-neon.md).

## Orden de despliegue

1. **API** primero, para tener su URL HTTPS.
2. **Vercel**: los dos frontends con la URL de la API.
3. **API** otra vez: poner en `CORS_ORIGINS` y `PUBLIC_ORIGIN` las URLs finales de Vercel y redeplegar.

Las variables `NEXT_PUBLIC_*` se fijan al compilar. Si cambia la URL de la API, hay que **redeplegar** los frontends.

## 1. API en Railway (quien tenga la cuenta)

1. **New Project → Deploy from GitHub repo →** `Kamus-Ac/Softtek-final`.
2. En el servicio, **Settings**:
   - **Root Directory**: `/services`
   - **Railway Config File**: `/services/railway.json` (Railway no lo busca dentro del Root Directory). Este archivo fija build por Dockerfile, health check en `/ready` y una sola réplica.
   - **Branch**: `develop` para la demo, o `main` cuando se fusione.
   - **Networking → Generate Domain**. Esa es la URL de la API, por ejemplo `https://zomak-api.up.railway.app`.
3. **Volumen** (para grabaciones): **Add Volume**, montado en `/data`. Añade la variable `RAILWAY_RUN_UID=0`, porque Railway monta el volumen como root y la imagen usa un usuario sin privilegios.
4. **Variables**:

| Variable                     | Valor                                                                                                                                                                                                                                                                        |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | Neon Console → **Connect** → rol `zomak_app`, **Connection pooling activado** (host con `-pooler`). Cambia el prefijo `postgresql://` por `postgresql+psycopg://…?sslmode=require&channel_binding=require`                                                                   |
| `MIGRATION_DATABASE_URL`     | **No la uses con Neon Production.** Ahí migra a mano con `zomak_owner` (ver abajo), porque cada tabla nueva necesita sus `GRANT` a `zomak_app`. Solo es cómoda con un único rol, como Neon Testing con `neondb_owner`: entonces cada arranque aplica `alembic upgrade head`. |
| `PUBLIC_ORIGIN`              | URL de Pública, por ejemplo `https://zomak-publica.vercel.app`                                                                                                                                                                                                               |
| `CORS_ORIGINS`               | `["https://zomak-publica.vercel.app","https://zomak-gestion.vercel.app"]` (orígenes exactos, sin barra final)                                                                                                                                                                |
| `RECORDINGS_MAX_GB`          | `0.4` con el volumen Free de 0,5 GB, o `4` con 5 GB en Hobby                                                                                                                                                                                                                 |
| `RECORDINGS_RETENTION_HOURS` | `24`                                                                                                                                                                                                                                                                         |
| `ZOMAK_AI_ENABLED`           | `false` (o `true` con `GEMINI_API_KEY` si se autoriza)                                                                                                                                                                                                                       |
| `RAILWAY_RUN_UID`            | `0` si hay volumen                                                                                                                                                                                                                                                           |

`ENVIRONMENT=production` y `RECORDINGS_DIRECTORY=/data/recordings` ya vienen en la imagen. `PORT` lo pone Railway. En el primer arranque, hasta tener las URLs de Vercel, usa valores provisionales `https://…` en `PUBLIC_ORIGIN` y `CORS_ORIGINS`: la API exige que existan.

5. Comprueba `https://<api>/health` y `https://<api>/ready` (deben responder `200`).

**Migrar a mano en Neon**, desde `services/`, con la conexión **directa** (sin `-pooler`) de `zomak_owner` y el prefijo `postgresql+psycopg://`. Según [postgresql-neon.md](postgresql-neon.md), Neon Testing y Production están en `0007_restaurant_owner`, y `develop` llega a `0017` (mesas, pedidos, cuentas, pagos, Cocina e inventario). Hay que subirlas **antes** de arrancar la API nueva, con respaldo previo:

```powershell
$env:DATABASE_URL = '<conexión directa de Neon>'
uv run --locked --no-sync alembic current
uv run --locked --no-sync alembic upgrade head
Remove-Item Env:DATABASE_URL
```

Después de migrar, concede a `zomak_app` los permisos sobre las tablas y secuencias nuevas como indica [postgresql-neon.md](postgresql-neon.md). Sin esos permisos la API responde con errores al usar esas funciones.

Los datos de demo (`bootstrap-admin`, `seed-public-demo --confirm-demo`) se cargan aparte, una sola vez, como indica [deployment.md](deployment.md#provisionar-una-instalación-de-demostración).

### Render como alternativa

**New → Web Service →** el repositorio, **Root Directory** `services`, runtime **Docker**, **Health Check Path** `/ready`. Mismas variables, sin volumen ni `RAILWAY_RUN_UID`. Las grabaciones quedan en disco efímero.

## 2. Frontends en Vercel (compañero de frontend)

Kamus-Ac debe importar el repositorio (Vercel exige al propietario para cuentas personales). Crea **dos proyectos** desde el mismo repositorio. La tabla completa está en [deployment.md](deployment.md#dep-06--dos-proyectos-nextjs-en-vercel). Lo mínimo:

| Ajuste                                     | Gestión                | Pública                |
| ------------------------------------------ | ---------------------- | ---------------------- |
| Root Directory                             | `apps/gestion`         | `apps/publica`         |
| Node.js                                    | `24.x`                 | `24.x`                 |
| Install Command                            | `npm ci --include=dev` | `npm ci --include=dev` |
| Include files outside the root directory   | Opcional               | **Activado**           |
| Skip deployments when there are no changes | Desactivado            | **Desactivado**        |

Variables (todas obligatorias en el build de Vercel; sin barra final):

| Proyecto | Variable                     | Valor          |
| -------- | ---------------------------- | -------------- |
| Gestión  | `NEXT_PUBLIC_BETA_API`       | URL de la API  |
| Gestión  | `NEXT_PUBLIC_PUBLIC_ORIGIN`  | URL de Pública |
| Pública  | `NEXT_PUBLIC_BETA_API`       | URL de la API  |
| Pública  | `BETA_API_URL`               | URL de la API  |
| Pública  | `PUBLIC_ORIGIN`              | URL de Pública |
| Pública  | `NEXT_PUBLIC_GESTION_ORIGIN` | URL de Gestión |

No definas `RESTAURANT_E2E` ni `RESTAURANT_SIMULATION`. Gestión deriva el WebSocket (`wss://<api>/ws`) de `NEXT_PUBLIC_BETA_API`, así que no hay variable aparte.

## 3. Cerrar el círculo

1. En la API, pon las URLs definitivas de Vercel en `PUBLIC_ORIGIN` y `CORS_ORIGINS` y redeplega.
2. Comprueba en el navegador:
   - Pública: directorio, ficha de restaurante, `/sitemap.xml` y una reserva con datos ficticios.
   - Gestión: login, Mesas, y que el indicador En vivo conecte (WebSocket). Reinicia la API y verifica que reconecta.
   - DevTools sin errores CORS.
3. Visión local apuntando a la API pública: `--api https://<api>` y el token de dispositivo en `BETA_VISION_TOKEN` ([services/vision/README.md](../services/vision/README.md)).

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
