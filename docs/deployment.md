# Despliegue de Zomak

## DEP-06 · Dos proyectos Next.js en Vercel

> Plan vigente para la demo: Pública y Gestión en Vercel, con cuentas separadas por restaurante. Ver [Hosting de la demo](hosting-demo.md) y [la guía paso a paso](hosting-paso-a-paso.md).

Configuración prevista para una demostración. Consulta de la documentación de Vercel y GitHub el 6 de diciembre de 2026.

| Ajuste | Gestión | Pública |
| --- | --- | --- |
| Nombre recomendado | `zomak-gestion` | `zomak-publica` |
| Repositorio | `Kamus-Ac/Softtek-final` | `Kamus-Ac/Softtek-final` |
| Production Branch | `main` | `main` |
| Root Directory | `apps/gestion` | `apps/publica` |
| Framework Preset | Next.js | Next.js |
| Node.js Version | `24.x` | `24.x` |
| Install Command | `npm ci --include=dev` | `npm ci --include=dev` |
| Build Command | `npm run build` | `npm run build` |
| Output Directory | Predeterminado del preset Next.js | Predeterminado del preset Next.js |
| Include files outside the root directory in the Build Step | Opcional | **Activado** |
| Skip deployments when there are no changes | Desactivado inicialmente | **Desactivado** |

Importa el mismo repositorio dos veces y selecciona la raíz correspondiente en cada proyecto. El preset empaqueta el resultado de Next.js de `.next`, incluidas las funciones de Pública. Deja el Output Directory sin override. Activa **Automatically expose System Environment Variables**. Configura las variables de abajo antes del primer build y conserva el comportamiento predeterminado de **Ignored Build Step**. Estas opciones se configuran en el proyecto, sin archivo `vercel.json`. [Monorepos](https://vercel.com/docs/monorepos) · [Next.js](https://vercel.com/docs/frameworks/nextjs) · [Configuración de proyectos](https://vercel.com/docs/project-configuration) · [Configuración del build y acceso fuera de la raíz](https://vercel.com/docs/builds/configure-a-build) · [Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Variables del sistema](https://vercel.com/docs/environment-variables/system-environment-variables).

Cada app tiene su propio `package.json`, `package-lock.json` y `tsconfig.json`. El paquete raíz coordina las tareas locales y contiene Playwright y Prettier. No define npm workspaces. Ambos frontends usan Next.js 16.4.6, React/React DOM 19.3.1, lucide-react 1.87.0 y TypeScript 5.9.3. Gestión también instala Instrument Sans, GrapesJS, CodeMirror, Three, Lucide y Prettier para su interfaz y editor. TypeScript, tipos y ESLint son dependencias de desarrollo. El build necesita TypeScript y tipos. Pública usa Node en ejecución para el SSR. FastAPI, datos y SAM 2.1 pertenecen al proyecto Python.

Pública importa `restaurantWidgetCss` desde `RestaurantScreen.tsx` y `availabilityQuery`, `populateRestaurantWidgets` y `publishedWidgets` desde `published-widgets.ts`. Las dos importaciones apuntan a [restaurant-widget-preview.ts](../apps/gestion/src/features/page-builder/utils/restaurant-widget-preview.ts), que usa esquemas y tipos locales de Gestión sin importar GrapesJS. El [next.config.ts de Pública](../apps/publica/next.config.ts) fija la raíz de Turbopack en el repositorio. Por ello, Pública necesita los **archivos fuente** de Gestión y solo instala sus propias dependencias. El análisis de cambios de Vercel para saltar builds requiere dependencias de workspace declaradas. Mientras compartamos archivos mediante rutas relativas, no se debe depender de ese análisis. Así, un cambio del renderizador compartido puede producir un build de Pública aunque su carpeta no haya cambiado. [Detección de proyectos afectados](https://vercel.com/docs/monorepos#skipping-unaffected-projects).

### Variables de los frontends

Los valores `example.invalid` ilustran el formato. Sustitúyelos por los orígenes HTTPS asignados en el entorno correspondiente, sin ruta, barra final ni credenciales. El build de Vercel exige todas las variables de cada proyecto. Un build local admite los valores por defecto de la tabla.

| Proyecto | Variable | Uso | Development | Preview (ejemplo) | Production (ejemplo) |
| --- | --- | --- | --- | --- | --- |
| Gestión | `NEXT_PUBLIC_BETA_API` | Navegador, fijada al compilar. API REST, WSS y visión | `http://127.0.0.1:3150` | `https://api-preview.example.invalid` | `https://api.example.invalid` |
| Gestión | `NEXT_PUBLIC_PUBLIC_ORIGIN` | Navegador, fijada al compilar. Enlaces a Pública | `http://127.0.0.1:5175` | `https://publica-preview.example.invalid` | `https://publica.example.invalid` |
| Pública | `NEXT_PUBLIC_BETA_API` | Navegador, fijada al compilar. Cuenta y reservas | `http://127.0.0.1:3150` | `https://api-preview.example.invalid` | `https://api.example.invalid` |
| Pública | `BETA_API_URL` | Servidor, en ejecución. Directorio, fichas, sitemap y widgets | `http://127.0.0.1:3150` | `https://api-preview.example.invalid` | `https://api.example.invalid` |
| Pública | `PUBLIC_ORIGIN` | Servidor, en build para robots y en ejecución para sitemap y canónicas | `http://127.0.0.1:5175` | Origen canónico de Producción una vez asignado | `https://publica.example.invalid` |
| Pública | `NEXT_PUBLIC_GESTION_ORIGIN` | Navegador, fijada al compilar. Enlace a Gestión | `http://127.0.0.1:5174` | `https://gestion-preview.example.invalid` | `https://gestion.example.invalid` |

Define `NEXT_PUBLIC_BETA_API` y `BETA_API_URL` con la misma API del entorno en Pública. Usa alias de Preview estables si necesitas probar REST o WebSocket desde el navegador. Si aún no existe un backend aislado, pospón la prueba interactiva de ese Preview. Conserva las credenciales de Postgres, Gemini y dispositivos exclusivamente en los procesos que las consumen. El build usa `NODE_ENV`, `VERCEL`, el identificador automático `VERCEL_DEPLOYMENT_ID` y los perfiles locales `RESTAURANT_E2E` y `RESTAURANT_SIMULATION`. Estos perfiles deben quedar ausentes en Vercel. El build genera `ZOMAK_FIXTURE_PROFILE`, `ZOMAK_FIXTURE_LOGIN_HINT` y, en Gestión, `ZOMAK_SW_VERSION`. Los dos primeros quedan vacíos en Vercel. El identificador de PWA es público y sirve para versionar Cache Storage. [Variables de entorno de Vercel](https://vercel.com/docs/environment-variables) · [Variables de Next.js y momento de evaluación](https://nextjs.org/docs/app/guides/environment-variables).

### GitHub, Preview y plan Hobby

GitHub identifica actualmente el repositorio como público, de cuenta personal y con `main` como rama predeterminada. **Kamus-Ac debe realizar la importación** con su cuenta GitHub conectada y dar acceso a ambos proyectos a la integración. Vercel exige que el propietario conecte los repositorios personales. Tras la conexión, por defecto un push o merge a `main` actualiza Producción y los pushes a otras ramas, incluido `develop`, generan Preview. Una PR de un fork puede requerir autorización. Comprueba un push de un colaborador directo y el acceso a cada Preview antes de dar por validada la automatización. La restricción de autor propietario que Vercel documenta para repositorios privados no se debe extrapolar a este repositorio público. Si cambia la visibilidad o el propietario del repositorio, revisa de nuevo la elegibilidad. La colaboración en GitHub tampoco concede acceso al panel de Vercel. [Repositorio](https://github.com/Kamus-Ac/Softtek-final) · [Permisos de importación con GitHub](https://vercel.com/docs/git/vercel-for-github#check-your-repository-permissions) · [Reglas de autores, ramas y forks](https://vercel.com/docs/git) · [Entornos Preview y Production](https://vercel.com/docs/deployments/environments).

Hobby solo es aplicable si la demo cumple las condiciones de uso personal y no comercial. La gratuidad de cara al usuario o el cobro simulado no deciden por sí solos la elegibilidad. Las asignaciones publicadas incluyen 100 GB de transferencia rápida, 10 GB de transferencia de origen y 4 h de CPU activa. El máximo documentado para funciones Hobby con Fluid Compute es 300 s. Pública tiene su propio límite de 5 s por consulta FastAPI, independiente del máximo de Vercel. Superar las cuotas puede impedir seguir usando el recurso hasta el siguiente periodo. [Hobby y uso incluido](https://vercel.com/docs/plans/hobby) · [Límites](https://vercel.com/docs/limits) · [Duración de funciones](https://vercel.com/docs/functions/configuring-functions/duration).

### API, SSR, WebSocket y PWA

- **FastAPI.** En `CORS_ORIGINS` añade los dos orígenes HTTPS exactos de navegador para Producción. Autoriza los alias de Preview solo en el backend de pruebas correspondiente. Mantén `PUBLIC_ORIGIN` de FastAPI en el origen canónico de Pública para enlaces de reserva. El SSR de Pública consulta FastAPI de servidor a servidor. En el navegador, CORS cubre `Authorization`, `Content-Type` y `X-Reservation-Token` y expone `Retry-After`. Conserva sesiones Bearer, autorización por restaurante y las cabeceras privadas de `/cuenta` y `/reserva/:id`. Prueba preflight y respuestas privadas en el proxy real.
- **WebSocket.** Gestión convierte el origen HTTPS de la API en WSS, conecta directamente a `/ws` y envía la sesión y el restaurante por el canal. El backend valida el origen y el ámbito. El cliente reintenta la conexión a los tres segundos tras un cierre. Vercel sirve el frontend y el upgrade ocurre en el proxy del backend.
- **Pública.** El directorio, las fichas y el sitemap son dinámicos. La ficha publica su URL canónica con `PUBLIC_ORIGIN` y conserva la vista embebida, el menú y el formulario de reserva. Los datos SSR se consultan con `no-store`. La ficha y el contenido publicado se consultan en secuencia. Los widgets de disponibilidad pueden añadir hasta 12 consultas únicas en paralelo, con degradación a un estado sin dato si alguna falla. Una API que tarde más de 5 s por consulta degradará el primer acceso o el sitemap. El directorio presenta un aviso de reintento, la ficha distingue `404` de fallos temporales y el sitemap depende de la API. No se añaden reintentos automáticos ni caché de contenido que pueda ocultar cambios publicados.
- **Gestión PWA.** El manifest y el icono están en `public/`. En build de producción se registra `sw.js`. El worker instala una caché nueva por despliegue, precarga el shell con los archivos estáticos iniciales y elimina versiones anteriores tras activar la nueva. La navegación raíz intenta la red y recupera el shell del mismo worker si está sin conexión. La caché admite solo el shell público y recursos estáticos del mismo origen. Las llamadas a FastAPI y las respuestas RSC quedan fuera. El plano de consulta sin conexión sigue en el almacenamiento local por usuario y restaurante. El cierre de sesión limpia la sesión y elimina el plano asociado al restaurante actual. Los tokens siguen en `localStorage`. Evita usar perfiles compartidos del navegador para cuentas operativas. Comprueba la instalación desde HTTPS y recarga una pestaña antigua si le faltan recursos tras un cambio de versión.
- **Gemini y visión.** `GEMINI_API_KEY` y `ZOMAK_AI_ENABLED` pertenecen a FastAPI. Para el productor local de visión, configura `--api https://api.example.invalid`, `--restaurant` con el ID asignado y el token de dispositivo en `BETA_VISION_TOKEN` o el nombre especificado por `--token-env`. El productor usa HTTPS contra las rutas de configuración, ingesta y cuadro en vivo. Los modelos y la captura se ejecutan localmente. [Puente de visión](../services/vision/README.md) · [Zomak AI](zomak-ai.md).

### Orden, validación y reversión

1. **DEP-07.** Neon Testing y Production quedaron migrados y aprovisionados según las pruebas manuales reportadas. Consulta la [guía de PostgreSQL en Neon](postgresql-neon.md) para conocer el inventario, la separación de roles, los respaldos y las verificaciones pendientes.
2. **DEP-08 previsto.** Preparar FastAPI en Railway, con Render como alternativa. Configurar solo la conexión pooled de aplicación en el entorno de ejecución. Validar `/health`, `/ready`, TLS, conexiones tras inactividad y upgrade WSS. Completar los ensayos de permisos y respaldo pendientes en entornos aislados.
3. **DEP-09 previsto.** Confirmar elegibilidad de Hobby y acceso de Kamus-Ac, crear ambos proyectos Vercel y validar Preview en `develop`. Ajustar CORS y el origen público de FastAPI con las URLs definitivas. Validar reserva, edición y publicación, sitemap, canónica, aislamiento, PWA, reconexión, límites, logs y rollback. Habilitar Gemini solo con autorización y cuota verificadas.
4. **Rollback.** En cada proyecto afectado, selecciona el despliegue anterior conocido en **Deployments → Instant Rollback**. Hobby permite volver al inmediatamente anterior. Comprueba primero que ese build usa orígenes, versión de API y esquema compatibles. El rollback conserva las variables de ese build y no revierte la base. Si cambiaron los orígenes, recompila con valores correctos. Verifica el shell PWA con recarga en línea y posterior consulta offline. Restaura la automatización según el estado de **Production Deployments** y verifica el siguiente push a `main`. [Instant Rollback](https://vercel.com/docs/instant-rollback).

Para reproducir instalación y compilación de los proyectos desde la raíz, usa Node 24 y estas órdenes. `npm run build` coordina los dos builds y utiliza los mismos scripts que cada proyecto de Vercel.

```powershell
npm ci --include=dev
npm --prefix apps/gestion ci --include=dev
npm --prefix apps/publica ci --include=dev
npm --prefix apps/gestion run build
npm --prefix apps/publica run build
npm run build
npm run typecheck
npm run lint
node --test "tests/*.test.js"
npm run test:e2e
```

Para probar `next start`, arranca cada frontend desde una terminal distinta con `npm --prefix apps/gestion start` y `npm --prefix apps/publica start`. Usa un FastAPI de prueba aislado. El runner Playwright prepara su propia base SQLite y desactiva Gemini real. Con API disponible, verifica el directorio, una ficha, `/sitemap.xml`, la sesión, el estado En vivo y la publicación. Sin API, vuelve a cargar el directorio y revisa su aviso de error temporal. Para probar la PWA, espera a que el worker controle la página, abre Mesas, desconecta la red y recarga. Luego instala un build nuevo y comprueba en DevTools que Cache Storage pasó a la nueva versión y solo contiene shell y estáticos. La validación de prompts de instalación y HTTPS en equipos reales queda para el hosting.

## Backend FastAPI

Usa Python 3.12 y `uv`. Ejecuta los comandos desde `services/`, donde viven `.python-version`, `pyproject.toml` y `uv.lock`.

## Desarrollo local y pruebas

```sh
uv sync --locked
uv run --no-sync python -m restaurant_backend.cli serve --reload
```

El servidor local escucha en `127.0.0.1:3150`. `--port` permite elegir otro puerto local. Sin `DATABASE_URL` se usa la SQLite de desarrollo en `services/data/beta.sqlite`. Sigue la [guía de servicios](services.md) para preparar esa base por separado.

Los lanzadores de pruebas pueden usar `ENVIRONMENT=test`, un `DATABASE_URL` que apunte a una base aislada y `INITIALIZE_TEST_DATABASE=true`. Esta última opción crea el esquema y carga datos demo en esa base. Las pruebas automatizadas usan fixtures con SQLite temporal.

### PostgreSQL local con Docker Compose

1. Instala [Docker Desktop](https://docs.docker.com/desktop/) si hace falta y ábrelo. En Windows, espera a que el motor de contenedores Linux esté operativo. Desde la raíz, `npm.cmd run setup:env` prepara los archivos faltantes de una copia nueva con la misma contraseña de Compose en FastAPI. Si ya tienes un volumen, conserva o recupera los valores con que lo inicializaste. Los comandos siguientes se ejecutan desde la raíz y son compatibles con PowerShell 5.1. [Configuración del equipo](team-onboarding.md#configurar-y-ejecutar-en-local).

   ```powershell
   docker version
   docker compose version
   npm.cmd run setup:env
   ```

2. Si preparas la configuración a mano, copia `.env.example` en el `.env` **de la raíz** si falta y asigna a `POSTGRES_PASSWORD` una contraseña local larga y exclusiva. `POSTGRES_DB` y `POSTGRES_USER` tienen el valor predeterminado `zomak_dev`. Cambia `POSTGRES_PORT` si `5433` está ocupado y actualiza también la URL de FastAPI. El puerto interno sigue siendo `5432` y el externo solo se publica en `127.0.0.1`. Git ignora el archivo `.env` local.

   Si usas caracteres con significado para el archivo `.env`, como `$`, escribe la contraseña entre comillas simples para evitar interpolación. Las comillas delimitan el valor y no forman parte de la contraseña. Para simplificar la configuración, también puedes usar una contraseña aleatoria con letras, números, guiones y guiones bajos.

3. Valida la configuración sin mostrar los valores expandidos, inicia PostgreSQL y comprueba el estado.

   ```powershell
   docker compose config --quiet
   docker compose up -d --wait postgres
   docker compose ps postgres
   docker compose port postgres 5432
   ```

4. Abre `psql` dentro del contenedor por TCP. Introduce la contraseña cuando se solicite. Si cambiaste el usuario o la base, sustituye los valores del comando. En la sesión puedes ejecutar `SELECT 1;`, `SHOW server_version;`, `SHOW server_encoding;` y `SHOW TimeZone;`. Sal con `\q`.

   ```powershell
   docker compose exec postgres psql -h 127.0.0.1 -U zomak_dev -d zomak_dev -W
   ```

5. Para detener el servicio conservando los datos, ejecuta `docker compose stop postgres`. Vuelve a iniciarlo con `docker compose up -d --wait postgres`. Mientras esté en ejecución, también puedes reiniciarlo con `docker compose restart postgres` y verificar el estado con `docker compose ps postgres`.

   `docker compose stop` conserva el contenedor y el volumen. `docker compose down` elimina el contenedor y la red de Compose y conserva el volumen nombrado `zomak_postgres_data`. **`docker compose down -v` elimina también el volumen y destruye los datos almacenados.** Usa `stop` para el trabajo habitual. Docker Desktop no vuelve a iniciar este contenedor automáticamente al arrancar. Los valores `POSTGRES_DB`, `POSTGRES_USER` y `POSTGRES_PASSWORD` inicializan un volumen vacío. Editar el `.env` después no cambia automáticamente las cuentas ni contraseñas de una base existente. [Referencia de Docker Compose](https://docs.docker.com/reference/cli/docker/compose/down/) y [documentación de la imagen oficial](https://hub.docker.com/_/postgres).

6. Configura FastAPI mediante `DATABASE_URL` en **`services/.env`** o en el entorno del proceso. Usa el usuario, la base y el puerto de Compose. El `.env` de la raíz configura Compose y mantiene la contraseña en su forma original. La URL de FastAPI debe usar la contraseña codificada para URL. Por ejemplo, `@` se representa como `%40`, `:` como `%3A`, `/` como `%2F`, `#` como `%23` y `%` como `%25`. [Configuración del backend y vuelta a SQLite](services.md#persistencia).

   ```dotenv
   # Ejemplo con marcadores. Sustituye USER, PASSWORD y DATABASE.
   DATABASE_URL=postgresql+psycopg://USER:PASSWORD@127.0.0.1:5433/DATABASE
   ```

   Un volumen recién creado contiene una base vacía. En esa base `psql` y `SELECT 1` funcionan y `/ready` devuelve `503` hasta aplicar las migraciones. Para volver a SQLite, quita `DATABASE_URL` de `services/.env` y del entorno del proceso, conserva `ENVIRONMENT=development` y reinicia FastAPI. PostgreSQL puede detenerse por separado y sus datos permanecen en el volumen.

### Migrar y verificar PostgreSQL local

Abre una sesión de PowerShell desde la raíz. Confirma el destino antes de aplicar revisiones. Si la base ya tiene datos, respáldala y verifica su revisión antes de continuar. Estos comandos usan la configuración predeterminada de Compose. Ajusta usuario, base o puerto si los cambiaste.

```powershell
docker compose exec -T postgres psql -X -U zomak_dev -d zomak_dev -c 'SELECT current_database()'
docker compose exec -T postgres psql -X -U zomak_dev -d zomak_dev -c '\dt public.*'

$dbPassword = Read-Host 'Contraseña local de PostgreSQL' -AsSecureString
$encodedPassword = [Uri]::EscapeDataString([System.Net.NetworkCredential]::new('', $dbPassword).Password)
$env:DATABASE_URL = 'postgresql+psycopg://zomak_dev:{0}@127.0.0.1:5433/zomak_dev' -f $encodedPassword
Remove-Variable dbPassword, encodedPassword
$env:ENVIRONMENT = 'development'
$env:INITIALIZE_TEST_DATABASE = 'false'

Set-Location services
uv run --locked --no-sync alembic heads
uv run --locked --no-sync alembic current
uv run --locked --no-sync alembic upgrade head
uv run --locked --no-sync alembic current
uv run --locked --no-sync alembic check
uv run --locked --no-sync python -m restaurant_backend.cli serve
```

`alembic current` muestra la revisión aplicada y `alembic check` comprueba la alineación con los modelos. La revisión esperada después de migrar es `0007_restaurant_owner`. Con el esquema aplicado, verifica que `/health` y `/ready` devuelvan `200`. La creación del esquema y la carga de datos son operaciones separadas. Cierra la sesión al terminar para retirar la URL temporal. [Pruebas de integración PostgreSQL](services.md#pruebas-de-integración-con-postgresql).

### Actualizar `zomak_dev` a `0007_restaurant_owner`

Cuando se autorice la migración, detén la API local y realiza el respaldo indicado abajo. Mantén PostgreSQL activo. Desde la raíz del repositorio, confirma que el destino es `zomak_dev` y que la revisión de origen es `0006_money_cents`. Ejecuta la migración antes de arrancar la nueva versión de la API.

```powershell
$source = docker compose exec -T postgres psql -X -At -v ON_ERROR_STOP=1 -U zomak_dev -d zomak_dev -c "SELECT current_database() || '/' || version_num FROM alembic_version"
if ($LASTEXITCODE -ne 0 -or $source -ne 'zomak_dev/0006_money_cents') {
    throw 'La base o la revisión de origen no coincide con lo esperado.'
}
$dbPassword = Read-Host 'Contraseña local de PostgreSQL' -AsSecureString
$encodedPassword = [Uri]::EscapeDataString([System.Net.NetworkCredential]::new('', $dbPassword).Password)
$env:DATABASE_URL = 'postgresql+psycopg://zomak_dev:{0}@127.0.0.1:5433/zomak_dev' -f $encodedPassword
Remove-Variable dbPassword, encodedPassword
Push-Location services
try {
    uv run --locked --no-sync alembic upgrade 0007_restaurant_owner
    if ($LASTEXITCODE -ne 0) { throw 'Falló la migración de propietarios.' }
    uv run --locked --no-sync alembic current
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo confirmar la revisión aplicada.' }
    uv run --locked --no-sync alembic check
    if ($LASTEXITCODE -ne 0) { throw 'El esquema no coincide con los modelos.' }
} finally {
    Pop-Location
    Remove-Item Env:DATABASE_URL
}
```

Reinicia la API con su configuración habitual. La migración no crea propietarios ni modifica las cuentas de gerente. El downgrade requiere comprobar que no existe ninguna cuenta de propietario, incluidas las desactivadas. Si ya hay propietarios, el downgrade se detiene y conserva sus datos. Planifica cualquier reversión de ese estado con el respaldo y una decisión explícita sobre las cuentas. [Jerarquía de Equipo](services.md#roles-y-administración-de-equipo).

### Crear y validar propietarios en Gestión

1. Inicia sesión con el administrador global existente. En **Restaurantes → Jardín de Tinta · Demo → Administrar → Equipo → + Usuario**, elige **Propietario** y crea una cuenta con su propio correo y contraseña.
2. Repite en **Terraza de Papel · Demo** con otro correo y otra contraseña. El correo es único en toda la base. Cuando ya hay un propietario activo, Equipo informa de ello y la API rechaza otra alta de ese rol con `409`.
3. Inicia sesión con cada propietario en un perfil separado. Comprueba que **Resumen**, **Equipo**, **Página digital** y **Visión y zonas** se muestran y que el menú global **Restaurantes** está reservado al administrador de plataforma. `GET /api/auth/me` debe indicar `owner` y el `restaurantId` esperado. `GET /api/restaurants` debe listar solo el restaurante asignado.
4. En **Equipo → + Usuario**, verifica que el Propietario puede elegir **Gerente**, **Mesero** o **Cocina**. Inicia sesión como Gerente y comprueba que solo puede elegir **Mesero** o **Cocina**. Comprueba que el Propietario activo carece de acción **Desactivar** incluso desde la sesión global. Para ensayar las bajas de gerentes, usa cuentas desechables en la base de pruebas.

### Respaldo y restauración local

Desde la raíz, genera el respaldo lógico con `pg_dump` en formato personalizado y cópialo fuera del repositorio. Esta forma conserva los bytes del archivo en PowerShell 5.1. Restaura primero en una base desechable nueva. El ejemplo asume que `zomak_test_restore` aún no existe. Detente si algún comando devuelve un error.

```powershell
$dumpName = 'zomak-' + [Guid]::NewGuid().ToString('N') + '.dump'
$dumpPath = Join-Path $env:TEMP $dumpName
docker compose exec -T postgres pg_dump -U zomak_dev -d zomak_dev --format=custom --no-owner --no-acl --file="/tmp/$dumpName"
docker compose cp "postgres:/tmp/$dumpName" $dumpPath
docker compose exec -T postgres createdb -U zomak_dev zomak_test_restore
docker compose exec -T postgres pg_restore -U zomak_dev -d zomak_test_restore --exit-on-error --single-transaction --no-owner --no-acl "/tmp/$dumpName"
docker compose exec -T postgres psql -X -U zomak_dev -d zomak_test_restore -c 'SELECT version_num FROM alembic_version'
```

Al restaurar más adelante, copia primero el archivo local al contenedor con `docker compose cp $dumpPath "postgres:/tmp/$dumpName"`. Verifica tablas, conteos y registros esperados en el destino. Conserva el archivo fuera de Git y con acceso restringido. [pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

## Producción

```sh
uv sync --locked --no-dev
uv run --no-sync python -m restaurant_backend.cli serve
```

Configura el primer comando como build y el segundo como start, con `services/` como directorio de trabajo. El entorno de build debe disponer de `uv` y seleccionar Python 3.12. Ambos comandos deben usar el mismo entorno virtual. El CLI, con `ENVIRONMENT=production`, escucha en `0.0.0.0` y exige el `PORT` que inyecta el proveedor. Usa un solo worker, ya que las conexiones WebSocket, los límites de solicitudes y el último cuadro de visión viven en memoria. La recarga automática queda deshabilitada.

| Variable | Configuración de producción |
| --- | --- |
| `ENVIRONMENT` | `production`. Activa las validaciones y el arranque en la interfaz del hosting. |
| `PORT` | Puerto TCP inyectado en el entorno del proceso por Railway o Render. |
| `DATABASE_URL` | Secreto del entorno de ejecución con la conexión pooled Neon de `zomak_app`, el driver `postgresql+psycopg` y las opciones TLS del proveedor. [Separación de conexiones](postgresql-neon.md#handoff-a-railway). |
| `PUBLIC_ORIGIN` | Origen HTTPS de Pública, usado para generar enlaces. |
| `CORS_ORIGINS` | Array JSON explícito con los orígenes de Pública y Gestión, por ejemplo `["https://publica.example.invalid","https://gestion.example.invalid"]`. Usa el origen canónico del navegador, sin barra final, ruta, comodín ni credenciales. |
| `INITIALIZE_TEST_DATABASE` | `false` u omitida. Está disponible únicamente en `ENVIRONMENT=test`. |
| `FORWARDED_ALLOW_IPS` | Opcional y leído del entorno del proceso. Solo utiliza una lista de IPs o CIDR de proxies verificados. |
| `ZOMAK_AI_ENABLED` | `false` para publicar con el editor manual. Usa `true` cuando se autorice habilitar Gemini con un proyecto Free Tier verificado. |
| `GEMINI_API_KEY` | Opcional. Secreto del servicio FastAPI para un proyecto Gemini Free Tier dedicado. |

Para el hosting de la demo hay una imagen lista en [services/Dockerfile](../services/Dockerfile), con `railway.json` y un arranque que puede migrar antes de servir. Pasos para el equipo en [Hosting de la demo](hosting-demo.md).

El arranque de producción solo inicia la API. Ejecuta las migraciones y el provisionamiento autorizado en un proceso separado, con la conexión directa de `zomak_owner` en Neon Production. Alembic comparte `Settings`. Si el trabajo de migración usa `ENVIRONMENT=production`, también debe proporcionar los orígenes requeridos y su propio `DATABASE_URL`. El productor de visión es independiente y se ejecuta localmente cuando se necesita.

### Zomak AI en Railway o Render

En Railway, abre **Variables** del servicio FastAPI y del entorno elegido. Guarda `GEMINI_API_KEY` como variable sellada y configura `ZOMAK_AI_ENABLED` y el modelo en ese mismo servicio. En Render, agrega las variables en **Environment** del Web Service de FastAPI. Vercel solo necesita la URL pública del backend. Conserva un proceso y una réplica de FastAPI para compartir los límites internos de 5 intentos por minuto, 20 por ventana de 24 horas y una generación simultánea. Para desactivar el servicio de IA, fija `ZOMAK_AI_ENABLED=false`, retira la clave y aplica el cambio al backend. `/health` y `/ready` son independientes de Gemini. [Variables de Railway](https://docs.railway.com/variables) · [Variables de Render](https://render.com/docs/configure-environment-variables) · [Configuración completa y prueba manual](zomak-ai.md).

Tras publicar el backend, verifica los orígenes, TLS y WebSockets, configura la observabilidad sin cuerpos ni secretos y comprueba el egreso a Google con una sola propuesta ficticia autorizada. Valida en AI Studio el acceso gratuito del proyecto y el modelo antes de habilitar el asistente. Si se añade otra réplica o se necesita una cuota que sobreviva a reinicios, evalúa un contador compartido.

### Provisionar una instalación de demostración

Desde `services/`, confirma que `DATABASE_URL` apunta al destino previsto y que Alembic ya preparó el esquema. Los dos comandos exigen un `DATABASE_URL` explícito. En producción se aplican también las validaciones de entorno y orígenes de esta guía.

```powershell
uv run --locked --no-sync python -m restaurant_backend.cli bootstrap-admin --name 'Administrador Zomak' --email 'operador@example.org'
uv run --locked --no-sync python -m restaurant_backend.cli seed-public-demo --confirm-demo
```

Sustituye el nombre y el correo por los del operador. Genera y guarda en un gestor una contraseña aleatoria y exclusiva, de 16 a 256 caracteres. El CLI la pide dos veces en una terminal sin eco. Evita espacios al principio o al final. Si el correo ya existe o hay un administrador de plataforma, el comando falla sin cambiar ninguna cuenta. Es una operación única por instalación. Usa el correo y la contraseña elegidos para entrar a Gestión después de crear los restaurantes demo.

`seed-public-demo --confirm-demo` autoriza crear dos restaurantes ficticios con horarios, mesas, zonas, menús y páginas publicadas. Las páginas usan estilos locales y el directorio no depende de imágenes externas. Los restaurantes se reconocen por su ID estable aunque después cambie su nombre o slug. Si ya existen, la repetición informa cero altas y conserva sus cambios. Si el slug de un fixture pertenece a otro registro, la transacción falla. Verifica en Pública el directorio, una ficha y su disponibilidad. Haz las reservas de prueba solo con datos ficticios. No se crean cuentas, reservas iniciales ni dispositivos. Correo y cobro siguen siendo simulados.

Reserva `seed-demo` y `seed-simulation` para bases locales aisladas de desarrollo y pruebas. Un build normal de producción deja vacíos los campos de autenticación. Las ayudas y credenciales de fixtures solo se habilitan con Next en desarrollo o en los perfiles locales de simulación y E2E. Vercel los deshabilita a nivel de configuración. No actives los perfiles locales en builds destinados a publicación. Guarda las URLs de base y las claves de servidor en variables privadas del proveedor o en los `.env` ignorados por Git para desarrollo local. Los dos comandos de provisionamiento se ejecutan fuera del arranque y fuera de los despliegues ordinarios.

### Protección de reservas y sesiones de la demo

- **En el código.** Los enlaces nuevos llevan el token en un fragmento de navegador. Pública lo envía a la API por encabezado en la consulta y por cuerpo al cancelar. La consulta admite enlaces heredados y Pública pasa su token al fragmento una vez cargada la página. Los flujos públicos de reserva omiten el correo de sus respuestas y la bandeja demo no muestra tokens. Las respuestas sensibles se marcan `no-store` y la confirmación usa `no-referrer`. FastAPI limita el cuerpo recibido a 2 MB y aplica límites por acción e IP en memoria. WebSocket exige un origen configurado en producción y autentica la sesión y el restaurante.
- **En el hosting.** Activa HTTPS/WSS, conserva los orígenes exactos y comprueba que CDN, logs y analítica excluyan cuerpos, encabezados de autorización y de reserva y query strings de enlaces heredados. Mantén un límite de cuerpo y de conexiones en el proxy. Los límites de la API son por proceso y se reinician con él. Si la IP del proxy se comparte, los usuarios pueden compartir cuota. Configura IPs confiables solo cuando el proveedor garantice el saneamiento de encabezados.
- **Riesgos residuales.** Las sesiones Bearer siguen en `localStorage`. Un script ejecutado en el mismo origen podría leerlas. Los tokens de reserva todavía se guardan en SQL y un enlace compartido concede acceso al titular del token. Las solicitudes iniciales con enlaces heredados aún pueden llevar el token en el query. Mantén la demo con datos ficticios, evita etiquetas de analítica en rutas privadas y restringe Gestión durante la publicación. La evaluación de cookies `HttpOnly`, caducidad y rotación de tokens, cuotas distribuidas y políticas adicionales de contenido queda para antes de una operación comercial.

## Health checks, proxy y proveedores

- **`GET /health` — liveness.** Conserva la respuesta existente y no consulta la base. Los lanzadores locales pueden seguir usándolo.
- **`GET /ready` — readiness.** Devuelve `200` con `{"status":"ready"}` si puede conectarse y resolver las tablas y columnas del ORM, o `503` con `{"status":"not_ready"}` si falla. La consulta no lee filas de negocio ni certifica la revisión de Alembic. El endpoint acota la espera a cuatro segundos y comparte una comprobación en curso entre solicitudes concurrentes. En PostgreSQL, también acota la espera de pool, la conexión y la ejecución de la consulta. No necesita Gemini ni un productor de visión.
- **Railway.** Configura `/ready` como Healthcheck Path. Railway usa ese check para decidir la promoción de la instancia nueva. Conserva `main` como rama de producción cuando se habilite el despliegue.
- **Render.** Configura `/ready` como Health Check Path del Web Service. Render también ejecuta el check en instancias activas. Usa el `PORT` del entorno y conserva `main` como rama de producción cuando se habilite el despliegue.
- **HTTPS y WebSockets.** Termina TLS en el proxy del proveedor, permite el upgrade en `/ws` y apunta `NEXT_PUBLIC_BETA_API` de Gestión al origen HTTPS directo del backend. El navegador conectará por WSS y su encabezado `Origin` se valida contra `CORS_ORIGINS`. Gestión intenta reconectar tras un reinicio. Prueba el upgrade y la reconexión en el proveedor antes de promover.
- **Encabezados reenviados.** Producción ignora encabezados como `X-Forwarded-For` y `X-Forwarded-Proto` por defecto. Habilita `FORWARDED_ALLOW_IPS` únicamente si el proveedor garantiza los saltos de confianza y sanea esos encabezados en el límite de entrada. Sin esa configuración, la API ve la dirección del proxy para controles por IP y puede generar redirecciones con esquema HTTP. Usa rutas canónicas y URLs HTTPS explícitas.

Referencias de configuración del proveedor [Railway Healthchecks](https://docs.railway.com/deployments/healthchecks), [Render Web Services](https://render.com/docs/web-services) y [Render Health Checks](https://render.com/docs/health-checks).

## Comprobación manual

1. Arranca el backend local y consulta `http://127.0.0.1:3150/health`. Consulta `/ready` en el mismo origen. Una base local preparada debe responder `200`. Para comprobar `503`, usa una base vacía aislada, fuera de la ubicación de datos habitual.
2. Para comprobar el perfil de producción en local, inyecta las variables de la tabla y usa una instancia PostgreSQL desechable, preparada por separado. Ejecuta el comando de producción y comprueba ambos endpoints en el `PORT` elegido. Con la base detenida o sin tablas, `/health` debe seguir respondiendo y `/ready` devolver `503`.
3. Deja `GEMINI_API_KEY` ausente y comprueba que el servidor responde. Desde Gestión, valida WSS con el origen permitido y vuelve a conectar tras reiniciar el backend.

DEP-03 validó Alembic en PostgreSQL local. Las [pruebas manuales de DEP-07](postgresql-neon.md#inventario-y-evidencia-de-cierre) reportan conexiones directa y pooled y `/ready` con Neon. Desde el hosting quedan por verificar la conexión pooled real y su comportamiento tras inactividad, interrupciones, WSS y encabezados del proxy.
