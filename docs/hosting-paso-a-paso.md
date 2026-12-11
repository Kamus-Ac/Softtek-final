# Hosting paso a paso (para quien nunca usó Neon, Railway ni Vercel)

Esta guía te lleva clic por clic. Al final tendrás:

- **La base de datos** en **Neon**. Ya existe y ya está migrada a `inventory_0017` (7 de diciembre de 2026).
- **La API** (FastAPI) en **Railway**, con una dirección como `https://zomak-api-production.up.railway.app`.
- **Pública** (directorio y fichas) en **Vercel**, por ejemplo `https://zomak-publica.vercel.app`.
- **Gestión** en **Vercel**, por ejemplo `https://zomak-gestion.vercel.app`. Hay una sola Gestión y cada restaurante entra con sus propias cuentas.

Hazlo en este orden. La guía de referencia con más detalle técnico es [hosting-demo.md](hosting-demo.md).

> **Regla de oro con las contraseñas.** Las cadenas de conexión de Neon contienen contraseñas. Pégalas solo en el campo de variables de Railway. No las pegues en el chat, en GitHub, en Vercel ni en archivos del repositorio.

Anota (en un gestor de contraseñas, no en el repo) estos valores conforme los vayas obteniendo:

| Nombre           | Ejemplo                                                                                         | Lo obtienes en |
| ---------------- | ----------------------------------------------------------------------------------------------- | -------------- |
| `URL_APP_POOLED` | `postgresql+psycopg://zomak_app:…@ep-xxx-pooler.us-east-1.aws.neon.tech/zomak?sslmode=require…` | Paso 1         |
| `URL_API`        | `https://zomak-api-production.up.railway.app`                                                   | Paso 2.3       |
| `URL_PUBLICA`    | `https://zomak-publica.vercel.app`                                                              | Paso 3         |
| `URL_GESTION`    | `https://zomak-gestion.vercel.app`                                                              | Paso 4         |

## Paso 1 · Neon: copiar la dirección de conexión

1. Entra a <https://console.neon.tech>, organización **Zomak**, proyecto **`zomak-production`**.
2. En **Dashboard** pulsa **Connect** y elige: **Branch** `production`, **Database** `zomak`, **Role** `zomak_app`, **Connection pooling** activado.
3. Copia la cadena. El host debe contener `-pooler`.
4. Cambia el inicio `postgresql://` por `postgresql+psycopg://`. Deja todo lo demás igual. Esa es tu `URL_APP_POOLED`.

No hay que migrar nada: Testing y Production ya están en `inventory_0017`, con snapshot previo `antes-migracion-0007-a-0017` y los permisos de `zomak_app`.

## Paso 2 · Railway (la API)

### 2.1 Cuenta y proyecto

1. Entra a <https://railway.com> → **Login with GitHub**.
2. **New Project → Deploy from GitHub repo → `Kamus-Ac/Softtek-final`**. Si no aparece, **Configure GitHub App** y da acceso al repo.
3. El primer intento fallará. Es normal: todavía no le dijiste dónde está la API.

### 2.2 Settings del servicio

Haz clic en el recuadro del servicio → pestaña **Settings**:

1. **Source → Add Root Directory**: escribe `/services`. El repositorio tiene varias apps en carpetas (`apps/gestion`, `apps/publica`, `services`); esto le dice a Railway que la API está en `services`.
2. **Branch connected to production**: **`main`**. Es la rama de hosting; antes de desplegar, `develop` debe estar fusionada en `main` (PR de `develop` → `main`), porque ahí llegan el Dockerfile y `railway.json`.
3. **Config-as-code → Railway Config File**: `/services/railway.json`. Así Railway usa el Dockerfile y comprueba `/ready` antes de dar por bueno un despliegue.
4. **Wait for CI**: puedes dejarlo apagado.

### 2.3 Dominio y disco

1. **Networking → Generate Domain**. Si pide puerto, `8080`. Anota la dirección con `https://` delante: es tu `URL_API`.
2. En el fondo del proyecto (el lienzo), clic derecho → **Volume** (o `Ctrl+K` y escribe "volume"). Conéctalo al servicio y pon **Mount path** `/data`. Ahí se guardan las grabaciones de cámara y las fotos que se suben desde Gestión (`/data/uploads`).

### 2.4 Variables

Pestaña **Variables** → **Raw Editor**. Pega esto y sustituye `<URL_APP_POOLED>`:

```dotenv
DATABASE_URL=<URL_APP_POOLED>
PORT=8080
PUBLIC_ORIGIN=https://zomak-publica.vercel.app
CORS_ORIGINS=["https://zomak-publica.vercel.app","https://zomak-gestion.vercel.app"]
RAILWAY_RUN_UID=0
RECORDINGS_MAX_GB=0.4
RECORDINGS_RETENTION_HOURS=24
ZOMAK_AI_ENABLED=false
```

- `PUBLIC_ORIGIN` y `CORS_ORIGINS` usan los nombres que pondrás en Vercel. Si Vercel te da otros, los corriges en el paso 5.
- `RECORDINGS_MAX_GB=0.4` es para el disco gratuito de 0,5 GB. Con Hobby (5 GB), usa `4`.

### 2.5 Desplegar y comprobar

1. Pulsa **Deploy** en el aviso morado de arriba (aplica todos los cambios juntos).
2. **Deployments** → el más reciente → **View logs**. Al final debe aparecer `Uvicorn running on http://0.0.0.0:8080`.
3. Abre `<URL_API>/ready` en el navegador: debe decir `{"status":"ready"}`.

Si sale un error, copia solo el mensaje (sin contraseñas) y pásamelo.

### 2.6 Activar el chat de Zomak AI (Gemini)

El chat de **Página digital → Zomak AI** en Gestión llama a Gemini desde la API, nunca desde el navegador. Por eso todo se configura en **Railway**. En Vercel no hay que agregar nada.

1. Abre [Google AI Studio → API Keys](https://aistudio.google.com/apikey) con la cuenta del proyecto Free Tier y copia la clave (empieza con `AIza`). Si ya la usas en tu `services/.env` local, puedes reutilizarla.
2. En Railway, servicio de la API → **Variables** → **New Variable**:
   - `GEMINI_API_KEY` = la clave. Usa el menú `⋮` → **Seal** para que quede sellada y nadie pueda volver a leerla.
   - Cambia `ZOMAK_AI_ENABLED` de `false` a `true`.
3. Pulsa **Deploy** en el aviso morado y espera a que `/ready` vuelva a responder `{"status":"ready"}`.
4. En Gestión (Vercel), abre **Página digital → Zomak AI** y pide «Crea una página elegante para mi restaurante». Debe aparecer una vista previa en unos segundos.

Para apagarlo, vuelve a poner `ZOMAK_AI_ENABLED=false` y despliega. Los límites internos (5 por minuto y 20 al día) protegen la cuota gratuita. Más detalle en [zomak-ai.md](zomak-ai.md).

**En tu laptop** es lo mismo, pero en `services/.env`: `ZOMAK_AI_ENABLED=true` y `GEMINI_API_KEY=<tu clave>`. La API solo lee ese archivo al arrancar, así que reiníciala después de cambiarlo.

## Paso 3 · Vercel: Pública

1. Entra a <https://vercel.com/signup> → **Hobby** → **Continue with GitHub**.
2. **Add New… → Project** → busca `Softtek-final` → **Import**. Si no aparece, **Adjust GitHub App Permissions**.
3. En **Configure Project**:
   - **Project Name**: `zomak-publica`
   - **Framework Preset**: `Next.js`
   - **Root Directory**: **Edit** → `apps/publica` → **Continue**
   - **Build and Output Settings → Install Command**: activa **Override** y escribe `npm ci --include=dev`
   - **Environment Variables** (sin barra al final):

     | Key                          | Value                              |
     | ---------------------------- | ---------------------------------- |
     | `NEXT_PUBLIC_BETA_API`       | tu `URL_API`                       |
     | `BETA_API_URL`               | tu `URL_API`                       |
     | `PUBLIC_ORIGIN`              | `https://zomak-publica.vercel.app` |
     | `NEXT_PUBLIC_GESTION_ORIGIN` | `https://zomak-gestion.vercel.app` |

4. **Deploy**. Al terminar, la dirección que aparece en **Domains** es tu `URL_PUBLICA`.
5. **Settings → Build and Deployment**: **Node.js Version** `24.x`; en **Root Directory**, **Include files outside the root directory** activado y **Skip deployments when there are no changes** desactivado. Si cambiaste algo, **Deployments → ⋯ → Redeploy**.

## Paso 4 · Vercel: Gestión

Repite el paso 3 con otro proyecto del mismo repositorio:

- **Project Name**: `zomak-gestion`
- **Root Directory**: `apps/gestion`
- **Install Command**: Override, `npm ci --include=dev`
- **Environment Variables**:

  | Key                         | Value            |
  | --------------------------- | ---------------- |
  | `NEXT_PUBLIC_BETA_API`      | tu `URL_API`     |
  | `NEXT_PUBLIC_PUBLIC_ORIGIN` | tu `URL_PUBLICA` |

- **Node.js Version** `24.x` en Settings.

La dirección de **Domains** es tu `URL_GESTION`.

## Paso 5 · Ajustar las direcciones finales

Si Vercel te dio nombres distintos a `zomak-publica.vercel.app` o `zomak-gestion.vercel.app`:

1. **Railway → Variables**: pon tu `URL_PUBLICA` en `PUBLIC_ORIGIN`, y tus `URL_PUBLICA` y `URL_GESTION` en `CORS_ORIGINS`. Aplica con **Deploy**.
2. **Vercel → zomak-publica → Settings → Environment Variables**: corrige `PUBLIC_ORIGIN` y `NEXT_PUBLIC_GESTION_ORIGIN`. **Redeploy**.
3. **Vercel → zomak-gestion**: corrige `NEXT_PUBLIC_PUBLIC_ORIGIN`. **Redeploy**.

Las variables `NEXT_PUBLIC_*` se fijan al compilar: cualquier cambio necesita **Redeploy**.

## Paso 6 · Cuentas de cada restaurante

Hay una sola Gestión. Cada cuenta pertenece a **un** restaurante y solo ve ese restaurante.

1. Abre tu `URL_GESTION` e inicia sesión con el **administrador de plataforma** que ya existe en Production. Lo creó Luis (DEP-07); pídele el correo y la contraseña.
2. **Restaurantes → + Restaurante**: crea cada restaurante real (nombre, slug y ciudad). Los dos restaurantes ficticios de la demo ya están.
3. En el restaurante: **Administrar → Equipo → + Usuario**, rol **Propietario**, con el correo del dueño y una contraseña nueva.
4. Pasa al dueño la `URL_GESTION`, su correo y su contraseña. Él entra y en **Equipo** crea a sus gerentes, meseros y cocina.

Un correo solo puede tener una cuenta, y una cuenta solo un restaurante. Si alguien maneja dos sucursales, necesita dos cuentas.

## Paso 7 · Prueba final

- [ ] `<URL_API>/ready` responde `{"status":"ready"}`.
- [ ] Pública muestra el directorio, una ficha y `/sitemap.xml`; Gestión abre con la landing de negocios.
- [ ] Una reserva de prueba (con datos ficticios) se completa.
- [ ] Un propietario entra a Gestión, ve **Mesas** y el indicador **En vivo**.
- [ ] Con el propietario de otro restaurante (otra ventana de incógnito), no aparece el primer restaurante.
- [ ] En el navegador, `F12 → Console` no muestra errores "CORS".

## Si algo sale mal

| Síntoma                                  | Qué revisar                                                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Railway falla en el build                | **Root Directory** `/services`, **Railway Config File** `/services/railway.json` y que `main` ya tenga fusionado `develop`. |
| Railway: `/ready` no responde 200        | Los logs. Suele ser `DATABASE_URL` mal copiada (falta `+psycopg` o la contraseña).                                          |
| Railway: error de permisos en `/data`    | Que exista `RAILWAY_RUN_UID=0`.                                                                                             |
| Vercel: "Configura … como origen HTTPS…" | Una variable con barra final, con ruta o sin `https://`.                                                                    |
| Error CORS en la consola                 | Que el origen exacto (por ejemplo `https://zomak-gestion.vercel.app`) esté en `CORS_ORIGINS` de Railway.                    |
| Gestión entra pero no marca **En vivo**  | Lo mismo: el WebSocket solo acepta los orígenes de `CORS_ORIGINS`.                                                          |
| Zomak AI: «está deshabilitada»           | `ZOMAK_AI_ENABLED=true` en Railway (o en `services/.env` local) y volver a desplegar o reiniciar la API.                    |
| Zomak AI: «todavía no está configurada»  | Falta `GEMINI_API_KEY` en el mismo servicio donde pusiste `ZOMAK_AI_ENABLED=true`.                                          |
| Zomak AI: «requiere revisión»            | La clave está mal copiada o fue revocada. Crea otra en AI Studio y reemplázala.                                             |
| Hay que deshacer la migración de la base | Neon → **Backup & restore** → snapshot `antes-migracion-0007-a-0017` → **Restore**. Avísame antes.                          |
