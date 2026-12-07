# Incorporación al equipo de Zomak

Esta guía aplica a `Kamus-Ac/Softtek-final` una vez incorporada `feature/deployment-infrastructure` en `develop`. El entorno habitual de cada integrante es local. Neon Testing sirve para validaciones coordinadas con datos ficticios y Production permanece separado.

## Arquitectura y versiones

| Área                                   | Responsabilidad                                                                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/gestion`                         | Next.js App Router, React y TypeScript. Operación, Equipo, editor GrapesJS, PWA y WebSocket.                                                                  |
| `apps/publica`                         | Next.js App Router. Directorio, fichas y sitemap dinámicos por SSR, reservas y cuenta de cliente. Importa el renderizador de widgets publicado de Gestión.    |
| `services`                             | FastAPI, SQLAlchemy, Alembic y Psycopg. Autenticación, operaciones y API REST beta. PostgreSQL local o Neon, con SQLite disponible para desarrollo y pruebas. |
| `services/vision`                      | Productor de visión y SAM 2.1 local, separado de FastAPI. Usa su propia instalación cuando se trabaja en visión.                                              |
| `contracts`, `docs/contracts`, `tests` | Contratos, documentación de la interfaz beta y pruebas del monorepo.                                                                                          |

La raíz coordina los comandos. Cada frontend tiene su propio lockfile y el backend se instala con `uv.lock`. Usa Node **24.x** con npm, Python **3.12** como versión de referencia, `uv`, Git y Docker con Compose v2 o posterior para PostgreSQL. La estación auditada usa Node 24.19.0, npm 11.17.0, Python 3.12.14 y uv 0.12.5. Los frontends fijan Next.js 16.4.6, React 19.3.1 y TypeScript 5.9.3. El lock de Python fija FastAPI 0.165.0, SQLAlchemy 2.1.9, Alembic 1.20.1 y Psycopg 3.3.9. Compose usa `postgres:17-alpine`; DEP-07 reportó PostgreSQL local 17.12 y Neon 18.7. Para Playwright, el perfil actual usa Chromium mediante Microsoft Edge. [Manifiesto raíz](../package.json) · [Backend](../services/pyproject.toml) · [Compose](../compose.yaml).

### Qué incorporan DEP-00 a DEP-07

| Tareas                      | Cambios que debe conocer el equipo                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DEP-00 y DEP-01             | Auditoría y objetivos del despliegue. Arranque de producción con `PORT`, un worker, orígenes explícitos y separación entre `/health` y `/ready`.                                |
| DEP-02 y DEP-03             | PostgreSQL local con Compose, compatibilidad de transacciones y migración de importes a centavos. Conservación de SQLite para desarrollo y pruebas.                             |
| DEP-04, DEP-04.1 y DEP-04.2 | Provisionamiento administrativo interactivo, catálogo de demostración, sesiones y reservas protegidas, y rol `owner` por restaurante.                                           |
| DEP-05, DEP-05.1 y DEP-05.2 | Gemini opcional, cuotas, recuperación acotada, diagnósticos y compatibilidad de propuestas, widgets y contenido.                                                                |
| DEP-05.3 y DEP-06           | Diseño actualizado de Gestión, Página digital destacada, PWA por versión y builds independientes para Vercel.                                                                   |
| DEP-07                      | PostgreSQL Testing y Production separados en Neon, revisión `0007_restaurant_owner`, roles de ejecución y administración separados en Production, y procedimientos de respaldo. |

## Preparar el repositorio y las dependencias

Una vez integrado el PR, clona el repositorio desde `develop`. Para una copia existente, conserva primero el trabajo propio, el archivo `services/.env` y los datos locales. Revisa `git status --short`, confirma la URL de `origin` y actualiza una copia limpia de `develop` con avance rápido. Si falla, revisa los commits locales con el equipo antes de reescribir historial.

```powershell
# Copia nueva
git clone --branch develop https://github.com/Kamus-Ac/Softtek-final.git
Set-Location Softtek-final

# Copia existente, desde su raíz y con el trabajo propio a salvo
git fetch origin
git switch develop
git pull --ff-only origin develop
```

Ejecuta estas órdenes desde la raíz y detente si falla alguna. Los ejemplos usan `npm.cmd` en PowerShell de Windows. En macOS o Linux usa `npm`. Si existe un servidor local de Next, detenlo antes de `npm ci`, porque Windows puede bloquear los binarios SWC abiertos. La instalación de abajo solo instala dependencias. `npm run setup` también aplica migraciones y carga fixtures, por lo que se reserva para una demo local desechable cuyo destino se haya verificado.

```powershell
npm.cmd ci --include=dev
npm.cmd --prefix apps/gestion ci --include=dev
npm.cmd --prefix apps/publica ci --include=dev
uv sync --project services --locked --python 3.12
```

## Configurar y ejecutar en local

1. Desde la raíz, ejecuta `npm.cmd run setup:env` en PowerShell o `npm run setup:env` en Linux y macOS. Solo requiere Node 24 y npm. En una copia nueva crea el `.env` de Compose, `services/.env` y los dos `.env.local`. Genera una contraseña local aleatoria y la codifica para `DATABASE_URL`. Deja la IA y la inicialización de pruebas desactivadas. Conserva archivos existentes y perfiles de Next.js que ya estén en uso. El comando prepara archivos. Docker, Alembic y la carga de datos se ejecutan por separado.
2. Lee y resuelve cualquier aviso antes de arrancar. Si ya tienes un volumen PostgreSQL, conserva o recupera sus valores originales, especialmente si faltan ambos archivos. El script comprueba los archivos y el entorno del proceso, y el volumen fija la contraseña al inicializarse. Cuando solo falta `services/.env`, el script puede reconstruirlo desde un `.env` de Compose válido. Cuando solo falta `.env` de Compose, el script conserva el backend y deja pendiente el origen de la contraseña. Para configurar a mano consulta los ejemplos de [Compose](../.env.example), [FastAPI](../services/.env.example), [Gestión](../apps/gestion/.env.example) y [Pública](../apps/publica/.env.example).
3. Para PostgreSQL local, valida con `docker compose config --quiet` y arranca `docker compose up -d --wait postgres`. Compose publica `127.0.0.1:5433`, con la base `zomak_dev` y el contenedor `zomak-postgres`. Para usar SQLite, omite `DATABASE_URL` tanto en `services/.env` como en el entorno del proceso. Si cambias un puerto o alias, actualiza los consumidores y los orígenes de `CORS_ORIGINS`. `localhost` y `127.0.0.1` son orígenes distintos. [Configuración PostgreSQL local](deployment.md#postgresql-local-con-docker-compose).

La URL de PostgreSQL usa `postgresql+psycopg://`. Codifica usuario y contraseña por separado, por ejemplo con `[Uri]::EscapeDataString()`, y conserva el host, puerto, base y el sufijo TLS para Neon. Activa una sola `DATABASE_URL`. El entorno del proceso tiene prioridad sobre los archivos. El `.env` raíz configura Compose, `services/.env` configura FastAPI y cada `.env.local` configura su app Next.js. Los archivos con valores locales quedan ignorados por Git.

| Proyecto | Variable                     | Valor local             | Uso                               |
| -------- | ---------------------------- | ----------------------- | --------------------------------- |
| Gestión  | `NEXT_PUBLIC_BETA_API`       | `http://127.0.0.1:3150` | REST y WebSocket en el navegador  |
| Gestión  | `NEXT_PUBLIC_PUBLIC_ORIGIN`  | `http://127.0.0.1:5175` | Enlace a Pública                  |
| Pública  | `NEXT_PUBLIC_BETA_API`       | `http://127.0.0.1:3150` | Cuenta y reservas en el navegador |
| Pública  | `BETA_API_URL`               | `http://127.0.0.1:3150` | API de servidor para SSR          |
| Pública  | `PUBLIC_ORIGIN`              | `http://127.0.0.1:5175` | Robots, sitemap y canónicas       |
| Pública  | `NEXT_PUBLIC_GESTION_ORIGIN` | `http://127.0.0.1:5174` | Enlace a Gestión                  |

Antes de iniciar una base local nueva o actualizar una existente, confirma que `DATABASE_URL` apunta a tu base. En una base existente, guarda un respaldo y comprueba la revisión aplicada. Prepara el esquema con Alembic desde la raíz.

```powershell
uv run --directory services --locked --no-sync alembic heads
uv run --directory services --locked --no-sync alembic current
uv run --directory services --locked --no-sync alembic upgrade head
uv run --directory services --locked --no-sync alembic check
```

Para una base local vacía con `DATABASE_URL` explícita, `bootstrap-admin --name --email` crea el primer administrador global y pide la contraseña dos veces con entrada oculta. `seed-public-demo --confirm-demo` crea dos restaurantes ficticios sin reemplazar datos previos. Los argumentos `--name` y `--email` requieren valores propios. Ejecuta los comandos desde `services/` con el CLI y solo para la instalación que verificaste. Para una demo integral desechable, `seed-demo` carga fixtures reservados a desarrollo y pruebas. [Comandos de provisionamiento](deployment.md#provisionar-una-instalación-de-demostración).

Desde la raíz, `npm run dev` levanta FastAPI y ambos frontends con recarga. `npm start` compila y levanta los frontends en modo de producción local. Gestión usa el puerto **5174**, Pública el **5175** y la API el **3150**. Comprueba `/health` y `/ready` en la API. Detén los procesos con **Ctrl+C** en la terminal que los inició y usa `docker compose stop postgres` para detener PostgreSQL conservando sus datos. El volumen de Compose contiene la base local y eliminarlo borra sus datos. [Arranque y persistencia local](deployment.md#desarrollo-local-y-pruebas).

### Actualizar una copia anterior

- Conserva el entorno y el volumen de cada integrante. Ejecuta `setup:env` para revisar la configuración y crear únicamente los archivos que falten. Compara los avisos con los ejemplos y reinstala desde los lockfiles.
- Si tu base estaba en `floor_0005`, revisa y aplica `0006_money_cents` y luego `0007_restaurant_owner`. Si ya estaba en `0006_money_cents`, aplica solo la revisión pendiente mediante `upgrade head`. Al terminar, confirma `current` y `check`. En SQLite y PostgreSQL, los importes pasan al modelo de centavos y el propietario activo se controla con un índice único parcial.
- Conserva las cuentas existentes. La migración de propietarios no asigna nuevos propietarios. Para añadirlos, usa una sesión de administrador global en Gestión y crea la cuenta desde **Restaurantes → Administrar → Equipo**.
- Cambia los consumidores de Equipo que esperen `200` al crear personal. La API beta responde `201`. Admite `owner` en los esquemas de rol, monta Gestión y Pública con sus lockfiles actuales y prueba los flujos de autorización y reservas. [Contrato OpenAPI beta](contracts/beta-openapi.yaml).

## Autenticación, permisos e IA

FastAPI usa contraseñas con Argon2, sesiones Bearer revocables y comprobaciones de rol y ámbito. El administrador global `platform_admin` administra restaurantes y puede crear propietarios. Cada `owner` administra un restaurante y su equipo de gerentes, meseros y cocina. Un `gerente` puede gestionar meseros y cocina. `mesero` y `cocina` tienen permisos operativos específicos. `customer` usa Pública y sus reservas propias. Se protege al propietario activo y al último responsable. Los enlaces nuevos de reserva llevan el token en el fragmento. La consulta lo envía en `X-Reservation-Token` y la cancelación en el cuerpo, con compatibilidad de lectura para enlaces heredados. [Roles y reglas de Equipo](services.md#roles-y-administración-de-equipo) · [Protección de reservas y sesiones](deployment.md#protección-de-reservas-y-sesiones-de-la-demo).

Gestión conserva los permisos al destacar **Página digital**. Zomak AI es opcional y el editor manual funciona sin Gemini. Solo FastAPI usa `GEMINI_API_KEY`. La configuración de referencia usa `gemini-3.5-flash-lite` y permite, ante un fallo recuperable, un segundo intento con `gemini-3.1-flash-lite` dentro del mismo plazo. Cada intento consume cuota. Los valores predeterminados son cinco intentos por usuario y por restaurante en 60 s, cinco por proceso en 60 s, veinte en 24 h y una generación concurrente. El plazo compartido es de 60 s y el máximo solicitado es de 8192 tokens de salida. Los contadores se reinician con el proceso. Deja la IA desactivada para las pruebas habituales y usa el proveedor simulado. [Configuración y privacidad de Zomak AI](zomak-ai.md).

## Responsables de PostgreSQL y backend

SQLite es un archivo local y serializa determinadas escrituras con `BEGIN IMMEDIATE`. PostgreSQL usa bloqueo de fila para asignaciones y transiciones concurrentes, con tipos y restricciones del servidor. Usa PostgreSQL local para validar cambios de esquema y concurrencia. Las pruebas rápidas en SQLite complementan esa verificación. El estado reportado en Neon es de **23 tablas en `public`**, incluida `alembic_version`, con **`0007_restaurant_owner`**. `/ready` comprueba tablas y columnas, pero la revisión se confirma mediante Alembic. [Compatibilidad y pruebas PostgreSQL](services.md#persistencia) · [Revisiones](../services/migrations/versions).

1. Antes de modificar modelos, actualiza tu base Git con `develop` y confirma el único head previsto con `alembic heads`. Si otro PR toca el esquema, coordina el orden y el padre de las revisiones. Si ya se publicaron dos heads, revisa una revisión de unión en un PR coordinado y ensaya ambos caminos de actualización. Conserva las revisiones aplicadas.
2. Actualiza el ORM y genera la revisión desde `services/` con `uv run --locked --no-sync alembic revision --autogenerate -m 'descripción'` contra una base local preparada. Revisa `revision`, `down_revision`, DDL, defaults, índices, datos existentes y el comportamiento de reversión. Alembic puede interpretar un renombrado como eliminación y alta. Para cambios incompatibles, separa ampliación de esquema, relleno de datos, cambio de consumidores y retiro, con respaldo y plan de recuperación.
3. Prueba instalación limpia y actualización desde la revisión anterior con datos ficticios en PostgreSQL local. Confirma `heads`, `current`, `check`, arranque y operaciones afectadas. Añade la comprobación en SQLite cuando la revisión mantenga compatibilidad. Versiona juntos ORM, migración y pruebas que correspondan. Los cambios de esquema de Neon deben provenir de revisiones en Git.
4. Solo el responsable autorizado aplica revisiones en Neon Testing, por conexión directa y después de coordinar el momento con el equipo. Verifica proyecto, rama, base, rol, revisión y respaldo antes del cambio. Revisa después los permisos sobre tablas y secuencias nuevas, sin otorgar escritura a `alembic_version` al rol de ejecución. Conserva el procedimiento de restauración aislada y prepara un respaldo antes de cambios delicados. [Procedimientos de Neon y recuperación](postgresql-neon.md).

Los roles PostgreSQL gobiernan conexiones y objetos SQL. Los roles de Zomak gobiernan acciones y restaurantes desde FastAPI. Una cuenta SQL con lectura sobre una tabla completa puede consultar filas de todos los restaurantes aun si su usuario de Gestión tiene un ámbito más estrecho. La separación por restaurante se valida en FastAPI. Evita dar SQL directo cuando basta un usuario funcional.

## Compartir Neon Testing sin exponer Production

El responsable de la base de datos ya tiene acceso administrativo a Testing y Production. El resto del equipo puede trabajar en local o con un acceso SQL individual y limitado a Testing. Los cambios de esquema se prueban localmente y los aplica el responsable de forma coordinada mediante Alembic.

- **Acceso a la consola.** Un administrador comprueba primero qué modelo de permisos y opciones ofrece la cuenta Free. En el modelo actual, invita al responsable desde **People** como **Collaborator** de organización y concédele el nivel mínimo en **Settings → Project permissions** de `zomak-testing`. **Viewer** sirve para revisar metadatos. **Editor** permite conexiones, SQL y cambios de recursos del proyecto, y requiere una necesidad administrativa explícita. Comprueba con esa cuenta que solo se ve Testing y revisa accesos heredados. En una cuenta con modelo heredado, usa **Settings → Sharing** de Testing solo si la opción sigue disponible y sus permisos son aceptables. Si el plan o el modelo no permiten el alcance requerido, el titular conserva la consola y provisiona únicamente accesos SQL individuales en Testing. [Organizaciones Neon](https://github.com/neondatabase/website/blob/main/content/docs/manage/orgs-manage.md) · [Permisos por proyecto](https://github.com/neondatabase/website/blob/main/content/docs/manage/user-permissions.md).
- **Acceso SQL.** El responsable crea un `LOGIN` individual limitado en Testing y lo identifica en el inventario privado. Concede `CONNECT`, `USAGE` de esquema y `SELECT` solo en objetos necesarios para consulta. Para una validación coordinada de FastAPI, añade los permisos de lectura del ORM, DML únicamente en las tablas de aplicación necesarias y acceso a las secuencias requeridas. Mantén la escritura de `alembic_version` y el DDL para el responsable de migraciones. Usa explícitamente roles sin privilegios administrativos ni membresía en `neon_superuser` y revisa los permisos efectivos. [Roles PostgreSQL en Neon](https://github.com/neondatabase/website/blob/main/content/docs/manage/roles.md) · [Ejemplo de auditoría de grants](postgresql-neon.md#rol-de-aplicación-de-production).
- **Uso y entrega.** Entrega cada secreto en el gestor del equipo con acceso individual. Para comprobar FastAPI contra Testing, inicia una API separada con la conexión **pooled**, TLS y Gemini desactivado, pasando `DATABASE_URL` solo a esa sesión. Conserva `services/.env` apuntando a la base local. La conexión **directa** es para el mantenimiento autorizado. Confirma el destino en la consola y valida la identidad SQL antes de usarlo. Evita suites destructivas, seeds y experimentos DDL en Testing compartido. Usa una base local desechable para esos flujos.
- **Cierre del acceso.** Al cambiar una responsabilidad o ante exposición, revoca los grants y el login o rota la credencial, comprueba y cierra las conexiones activas que deban terminar y retira la invitación de consola si ya no corresponde. Verifica el cambio con una conexión nueva. Conserva en Production los roles propios de ejecución y administración y los secretos reservados a los responsables de ese entorno. [Separación de entorno en Railway](postgresql-neon.md#handoff-a-railway).

## Pruebas, diagnóstico y Pull Requests

Si `setup:env` detecta una configuración parcial o una conexión local distinta de la de Compose, revisa los valores efectivos en la terminal y en los archivos sin imprimirlos. Si hay un volumen previo, recupera su configuración original. Usa `docker compose config --quiet` para comprobar la validez de Compose.

En una terminal que apunte al entorno local, ejecuta las verificaciones desde la raíz. El runner Playwright levanta su SQLite desechable con IA real desactivada. Para pruebas PostgreSQL usa la fixture restringida a `zomak_test_*` en loopback. Comprueba las rutas específicas de la funcionalidad modificada y revisa los comandos del repositorio antes de agregar otro perfil.

```powershell
node --test 'tests/*.test.js'
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
uv run --directory services --locked --no-sync pytest -q
npm.cmd run test:e2e
```

| Síntoma                                               | Comprobación                                                                                                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health` responde y `/ready` devuelve 503            | Revisa la base objetivo, conectividad, permisos de lectura y migraciones. Si Neon se acaba de activar, mide la espera y verifica la conexión nueva. |
| El navegador recibe un error CORS o WebSocket         | Verifica el origen exacto, puerto, `NEXT_PUBLIC_BETA_API` y sesión. En HTTPS la conexión es WSS.                                                    |
| Pública carga, pero el directorio muestra error       | Verifica `BETA_API_URL` del SSR y, por separado, la URL pública del navegador. El SSR espera hasta 5 s por consulta.                                |
| El formulario de acceso aparece vacío en build normal | Las ayudas de credenciales solo aparecen en perfiles locales de desarrollo, simulación o E2E. Usa la cuenta provisionada para ese entorno.          |
| `npm ci` devuelve EPERM en Windows                    | Detén el Next de esa carpeta y repite `npm ci`.                                                                                                     |
| Zomak AI devuelve 429 o aparece deshabilitado         | Revisa el código de error y `Retry-After`, el entorno y las cuotas. Usa el editor manual o un proveedor simulado según la prueba.                   |

`main` es producción y `develop` es integración. Crea ramas de trabajo desde `develop` actualizado. Abre PR hacia `develop` con descripción, impacto, pasos de actualización, pruebas, revisión de esquema si aplica y verificaciones pendientes. Si un PR cambia la interfaz beta, actualiza el contrato, los consumidores y sus pruebas juntos. Si toca modelos, solicita revisión del responsable PostgreSQL. Antes de integrar, actualiza referencias y revisa los commits nuevos y el estado de los checks. Tras incorporar la infraestructura, crea `feature/deployment-hosting` desde el nuevo `develop` para Railway y Vercel. [Guía de despliegue](deployment.md).
