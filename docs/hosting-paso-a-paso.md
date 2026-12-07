# Hosting paso a paso (para quien nunca usó Neon, Railway ni Vercel)

Esta guía te lleva clic por clic. Al final tendrás:

- **La API** (FastAPI) funcionando en **Railway**, con una dirección como `https://zomak-api-production.up.railway.app`.
- **Pública** (directorio, fichas y `/business`) en **Vercel**, con una dirección como `https://zomak-publica.vercel.app`.
- **La base de datos** en **Neon** (ya existe; solo hay que actualizarla).
- **Gestión** corriendo en la computadora de cada restaurante y conectada a la API.

Tiempo estimado: 1 a 2 horas la primera vez. Hazlo en este orden. La guía de referencia con más detalle técnico es [hosting-demo.md](hosting-demo.md).

> **Regla de oro con las contraseñas.** Las cadenas de conexión de Neon contienen contraseñas. Pégalas solo en los campos de variables de Railway. No las pegues en el chat, en GitHub, en Vercel ni en archivos del repositorio.

## Antes de empezar: qué necesitas

1. Tu cuenta de **GitHub** (`Kamus-Ac`). Railway y Vercel se crean entrando con GitHub.
2. **Acceso a Neon.** La base ya la creó quien configuró DEP-07, en dos proyectos: `zomak-testing` y `zomak-production`. Necesitas una de estas dos cosas:
   - Que esa persona te invite a la organización de Neon (Neon → **Settings → People → Invite**) con permiso de **Editor** sobre `zomak-production`, **o**
   - Que esa persona haga contigo los pasos de Neon y te pase las dos cadenas de conexión del paso 1.3 por un canal privado.
3. Las **contraseñas** de los roles `zomak_owner` y `zomak_app` de Production. Las creó esa misma persona; Neon no siempre las muestra.
4. Tu computadora con el repositorio (`C:\Users\acman\Desktop\Softtek-final`) y **Node 24** (solo para el paso 4, Gestión local).

Anota en un papel o un gestor de contraseñas (no en el repo) estos valores conforme los vayas obteniendo:

| Nombre              | Ejemplo                                                                                 | Lo obtienes en |
| ------------------- | --------------------------------------------------------------------------------------- | -------------- |
| `URL_DUENO_DIRECTA` | `postgresql://zomak_owner:…@ep-xxx.us-east-1.aws.neon.tech/zomak?sslmode=require…`      | Paso 1.3       |
| `URL_APP_POOLED`    | `postgresql://zomak_app:…@ep-xxx-pooler.us-east-1.aws.neon.tech/zomak?sslmode=require…` | Paso 1.3       |
| `URL_API`           | `https://zomak-api-production.up.railway.app`                                           | Paso 2.4       |
| `URL_PUBLICA`       | `https://zomak-publica.vercel.app`                                                      | Paso 3.5       |

## Paso 1 · Neon (la base de datos)

Neon es donde vive PostgreSQL. No vas a crear nada nuevo: solo un respaldo y copiar dos direcciones.

### 1.1 Entrar

1. Ve a <https://console.neon.tech> y entra con la cuenta que te invitaron.
2. Arriba a la izquierda elige la organización y el proyecto **`zomak-production`**.

### 1.2 Respaldo antes de tocar nada

1. En el menú de la izquierda abre **Backup & restore**. Si no ves la opción de snapshots, activa el interruptor **Enhanced view**.
2. Asegúrate de que la rama seleccionada es **`production`**.
3. Pulsa **Create snapshot**. Espera a que aparezca en la lista como **Manual snapshot** con la fecha de hoy.

El plan gratuito permite un snapshot manual. Si ya existe uno viejo, bórralo o pide a quien lo creó que confirme antes. Además, Neon guarda unas horas de historial para restaurar a un momento anterior.

### 1.3 Copiar las dos direcciones de conexión

1. En la página principal del proyecto (**Dashboard**) pulsa el botón **Connect**.
2. En la ventana que se abre, elige:
   - **Branch**: `production`
   - **Database**: `zomak`
   - **Role**: `zomak_owner`
   - **Connection pooling**: **apagado**
3. Copia la cadena que empieza con `postgresql://`. Esa es tu `URL_DUENO_DIRECTA`. Fíjate que el host **no** contiene `-pooler`.
4. Cambia **Role** a `zomak_app` y **enciende** **Connection pooling**. Copia la cadena. Esa es tu `URL_APP_POOLED` (el host **sí** contiene `-pooler`).
5. Si en lugar de la contraseña ves asteriscos o un marcador como `****`, pide la contraseña de ese rol a quien configuró Neon y ponla en su lugar.

### 1.4 Adaptar las dos direcciones

En las dos cadenas cambia el inicio `postgresql://` por `postgresql+psycopg://`. Deja todo lo demás igual, incluido el final `?sslmode=require&channel_binding=require` (si no lo trae, añade `?sslmode=require`).

Listo con Neon. **La base ya está migrada** a `inventory_0017` en Testing y Production (7 de diciembre de 2026), con los permisos de `zomak_app`. En el paso 2.4 omite `MIGRATION_DATABASE_URL` y `APP_DATABASE_ROLE` y sáltate el paso 2.6. Solo las usarás cuando lleguen migraciones nuevas.

## Paso 2 · Railway (la API)

Railway ejecuta la API en un servidor que está siempre encendido.

### 2.1 Crear la cuenta y el proyecto

1. Ve a <https://railway.com> y pulsa **Login → Login with GitHub**. Acepta los permisos.
2. Pulsa **New Project → Deploy from GitHub repo**.
3. Si no aparece `Kamus-Ac/Softtek-final`, pulsa **Configure GitHub App**, da acceso a ese repositorio y vuelve.
4. Elige **`Kamus-Ac/Softtek-final`**. Railway crea un servicio y empezará a construir. **Es normal que este primer intento falle**: aún no está configurado.

### 2.2 Configurar el servicio

Haz clic en el recuadro del servicio y abre la pestaña **Settings**:

1. **Source → Root Directory**: escribe `/services`.
2. **Source → Branch**: `develop` (o `main` si ya fusionaron a `main`).
3. **Config-as-code → Railway Config File**: escribe `/services/railway.json`. Esto le dice a Railway que use el Dockerfile y que compruebe `/ready`.
4. **Networking → Public Networking → Generate Domain**. Si te pregunta el puerto, escribe `8080`. Copia la dirección que aparece (por ejemplo `zomak-api-production.up.railway.app`) y anótala como `URL_API`, con `https://` delante.

### 2.3 Añadir el disco para grabaciones

1. En el lienzo del proyecto (el fondo con los recuadros), haz clic derecho y elige **Volume** (o pulsa `Ctrl+K` y escribe "volume").
2. Conéctalo a tu servicio de la API.
3. **Mount path**: `/data`.

### 2.4 Variables

Abre la pestaña **Variables** del servicio y pulsa **Raw Editor**. Pega esto, sustituyendo lo que está entre `<>`:

```dotenv
DATABASE_URL=<URL_APP_POOLED>
MIGRATION_DATABASE_URL=<URL_DUENO_DIRECTA>
APP_DATABASE_ROLE=zomak_app
PUBLIC_ORIGIN=https://zomak-publica.vercel.app
CORS_ORIGINS=["https://zomak-publica.vercel.app","http://127.0.0.1:5174","http://localhost:5174"]
PORT=8080
RAILWAY_RUN_UID=0
RECORDINGS_MAX_GB=0.4
RECORDINGS_RETENTION_HOURS=24
ZOMAK_AI_ENABLED=false
```

- `PUBLIC_ORIGIN` y `CORS_ORIGINS` llevan de momento un nombre provisional de Vercel. Lo corregirás en el paso 3.6 si Vercel te da otro.
- `MIGRATION_DATABASE_URL` y `APP_DATABASE_ROLE` hacen que, al arrancar, la API actualice la base (migraciones `0007` → `inventory_0017`) y dé permisos a `zomak_app` sobre las tablas nuevas. Se quitan en el paso 2.6.
- `RECORDINGS_MAX_GB=0.4` es para el disco gratuito de 0,5 GB. Si pagas Hobby (5 GB), usa `4`.

Pulsa **Update Variables** y luego **Deploy** (o el botón morado que aparezca para aplicar cambios).

### 2.5 Ver que arrancó

1. Abre la pestaña **Deployments** y haz clic en el despliegue más reciente → **View logs**.
2. En **Deploy Logs** deberías ver, en este orden:
   - `Aplicando migraciones de Alembic antes de arrancar`
   - `Permisos de la API concedidos a zomak_app.`
   - `Uvicorn running on http://0.0.0.0:8080`
3. Abre en el navegador `<URL_API>/ready`. Debe decir `{"status":"ready"}`.

Si ves un error, copia **solo el mensaje de error** (sin contraseñas) y pásamelo.

### 2.6 Quitar las variables de migración

Ya no hacen falta y es mejor que la contraseña del dueño no se quede en Railway.

1. **Variables** → borra `MIGRATION_DATABASE_URL` y `APP_DATABASE_ROLE` (menú de tres puntos → **Remove**).
2. Aplica el cambio (**Deploy**). Railway reinicia la API.
3. Vuelve a abrir `<URL_API>/ready`: debe seguir diciendo `{"status":"ready"}`.

Cada vez que en el futuro se fusionen migraciones nuevas, repite 2.4 (solo esas dos variables) → 2.5 → 2.6.

## Paso 3 · Vercel (Pública y /business)

### 3.1 Crear la cuenta

1. Ve a <https://vercel.com/signup>, elige **Hobby** y **Continue with GitHub**.

### 3.2 Importar el repositorio

1. En el panel, pulsa **Add New… → Project**.
2. En **Import Git Repository**, busca `Softtek-final` y pulsa **Import**. Si no aparece, pulsa **Adjust GitHub App Permissions** y da acceso al repositorio.

### 3.3 Configurar antes de desplegar

En la pantalla **Configure Project**:

1. **Project Name**: `zomak-publica` (así la dirección será `zomak-publica.vercel.app` si está libre).
2. **Framework Preset**: `Next.js`.
3. **Root Directory**: pulsa **Edit**, elige `apps/publica` y **Continue**.
4. Despliega **Build and Output Settings** y activa **Override** en **Install Command**. Escribe `npm ci --include=dev`. Deja el resto como está.
5. Despliega **Environment Variables** y añade estas cuatro (Key / Value), sin barra al final:

| Key                          | Value                              |
| ---------------------------- | ---------------------------------- |
| `NEXT_PUBLIC_BETA_API`       | tu `URL_API`                       |
| `BETA_API_URL`               | tu `URL_API`                       |
| `PUBLIC_ORIGIN`              | `https://zomak-publica.vercel.app` |
| `NEXT_PUBLIC_GESTION_ORIGIN` | `http://127.0.0.1:5174`            |

6. Pulsa **Deploy**. Tarda unos minutos.

### 3.4 Ajustes tras el primer despliegue

En el proyecto, **Settings → Build and Deployment**:

1. **Node.js Version**: `24.x`.
2. En **Root Directory**, comprueba que **Include files outside the root directory in the Build Step** está **activado** y que **Skip deployments when there are no changes…** está **desactivado**.

Si cambiaste algo, ve a **Deployments**, abre los tres puntos del último y pulsa **Redeploy**.

### 3.5 Anotar la dirección

En la pestaña del proyecto verás **Domains**. Esa es tu `URL_PUBLICA`, por ejemplo `https://zomak-publica.vercel.app`.

### 3.6 Si la dirección es distinta a la provisional

Si Vercel te dio otra dirección (por ejemplo `zomak-publica-abc.vercel.app`):

1. En **Vercel → Settings → Environment Variables**, cambia `PUBLIC_ORIGIN` a tu `URL_PUBLICA` y haz **Redeploy**.
2. En **Railway → Variables**, cambia `PUBLIC_ORIGIN` y el primer valor de `CORS_ORIGINS` a tu `URL_PUBLICA`, y aplica.

### 3.7 Comprobar

Abre tu `URL_PUBLICA`: debe verse el directorio de restaurantes. Abre también `/business` y `/sitemap.xml`.

## Paso 4 · Gestión en la computadora del restaurante

Esto se hace en cada computadora donde se use Gestión. No necesita Docker ni la API local.

1. Abre PowerShell en la carpeta del repositorio (`C:\Users\acman\Desktop\Softtek-final`) y actualízalo: `git pull`.
2. Crea el archivo `apps\gestion\.env.local` (si existe, reemplaza su contenido) con:

   ```dotenv
   NEXT_PUBLIC_BETA_API=<URL_API>
   NEXT_PUBLIC_PUBLIC_ORIGIN=<URL_PUBLICA>
   ```

3. Instala, compila y arranca:

   ```powershell
   npm.cmd --prefix apps/gestion ci --include=dev
   npm.cmd --prefix apps/gestion run build
   npm.cmd --prefix apps/gestion start
   ```

   No uses `npm run dev`: ese modo carga datos de prueba.

4. Abre <http://127.0.0.1:5174> e inicia sesión con la cuenta del restaurante.
5. Para apagarla, cierra la ventana de PowerShell. Para volver a usarla, repite solo `npm.cmd --prefix apps/gestion start`. Si cambia la `URL_API` o actualizas el código, repite los pasos 2 y 3.

## Paso 5 · Prueba final

- [ ] `<URL_API>/ready` responde `{"status":"ready"}`.
- [ ] Pública muestra el directorio, una ficha y `/business`.
- [ ] Una reserva de prueba (con datos ficticios) se completa.
- [ ] Gestión local inicia sesión y en **Mesas** aparece el indicador **En vivo**.
- [ ] En el navegador, `F12 → Console` no muestra errores en rojo de "CORS".

## Si algo sale mal

| Síntoma                                     | Qué revisar                                                                                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Railway: el despliegue falla en el build    | Que **Root Directory** sea `/services` y **Railway Config File** `/services/railway.json`.                        |
| Railway: `/ready` no responde 200           | Los logs del despliegue. Suele ser `DATABASE_URL` mal copiada (falta `+psycopg` o la contraseña).                 |
| Railway: error de permisos en `/data`       | Que exista `RAILWAY_RUN_UID=0`.                                                                                   |
| Vercel: "Configura … como origen HTTPS…"    | Una variable con barra final, con ruta o sin `https://`.                                                          |
| Gestión o Pública: error CORS en la consola | Que el origen exacto (por ejemplo `https://zomak-publica.vercel.app`) esté en `CORS_ORIGINS` de Railway.          |
| Hay que deshacer la migración               | Neon → **Backup & restore** → tu snapshot → **Restore → One-step restore**. Avísame antes para revisar el estado. |
