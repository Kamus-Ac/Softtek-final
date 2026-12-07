# Proyecto services — backend y visión Python

Python 3.12+, FastAPI, Pydantic, SQLAlchemy y Alembic. Un único pyproject.toml, un uv.lock y un entorno services/.venv para todo el backend. API, dominio, persistencia y visión son módulos del mismo proyecto, no servicios Node ocultos.

Desde services:

    uv sync --frozen
    uv run python -m restaurant_backend.cli migrate
    uv run python -m restaurant_backend.cli seed-demo
    uv run python -m restaurant_backend.cli serve --reload

La API queda en http://127.0.0.1:3150; Swagger en /docs, el contrato generado en /openapi.json. Para iniciar solo backend no se instala ni ejecuta npm.

La carga seed-demo es explícita e idempotente, y está deshabilitada fuera de development y test. Los datos no se crean automáticamente al importar la aplicación en producción.

Para configurar el arranque de producción y los health checks, consulta la [guía de despliegue](deployment.md).

## Zomak AI

El backend usa HTTPX para enviar una petición REST asíncrona al modelo `gemini-3.5-flash-lite`. Ante un fallo recuperable puede usar `gemini-3.1-flash-lite` una sola vez dentro del mismo plazo, con una reserva de cuota independiente. La integración requiere `ZOMAK_AI_ENABLED=true` y `GEMINI_API_KEY` de un proyecto Free Tier. El editor manual y los health checks funcionan con la IA deshabilitada o sin clave. El límite de consumo vive en memoria y presupone un solo proceso de FastAPI. [Variables, privacidad y prueba manual](zomak-ai.md).

## Provisionamiento administrativo y demo pública

Con el esquema migrado y un `DATABASE_URL` explícito, ejecuta `bootstrap-admin --name "Nombre" --email "operador@example.org"` mediante el CLI desde `services/`. Introduce la contraseña en la terminal cuando se solicite. El comando usa Argon2 y crea únicamente el primer `platform_admin`. Repetirlo o reutilizar el correo de otra cuenta falla sin modificar usuarios ni privilegios. Ejecuta `seed-public-demo --confirm-demo` para cargar el catálogo ficticio y las páginas publicadas. La carga no crea cuentas ni reemplaza cambios y puede repetirse para verificar que informa cero altas. Usa `seed-demo` y `seed-simulation` solo en los flujos locales previstos. [Comandos completos, secretos y controles de la demo](deployment.md#provisionar-una-instalación-de-demostración)

## Persistencia

En desarrollo se usa `services/data/beta.sqlite` cuando no se configura `DATABASE_URL`. PostgreSQL local es optativo. Sigue la [guía de Docker Compose](deployment.md#postgresql-local-con-docker-compose) para levantar la base en `127.0.0.1:5433`. El `.env` de la raíz configura el contenedor. El backend lee `DATABASE_URL` de `services/.env` o del entorno del proceso.

Desde la raíz, `npm run setup:env` genera el perfil PostgreSQL local cuando faltan los archivos y conserva una configuración existente. Para Neon Testing usa un acceso individual autorizado y una conexión pooled con TLS en una sesión separada. El entorno del proceso tiene prioridad sobre `services/.env`. [Configuración del equipo](team-onboarding.md#configurar-y-ejecutar-en-local).

Para seleccionar PostgreSQL, usa `postgresql+psycopg://USER:PASSWORD@127.0.0.1:5433/DATABASE` con tus valores locales. Codifica los caracteres especiales de la contraseña antes de insertarla en la URL y conserva el valor original en el `.env` de Compose. No versiones la URL real. [Migrar y verificar PostgreSQL local](deployment.md#migrar-y-verificar-postgresql-local).

Para Neon Production, FastAPI usa la conexión pooled de `zomak_app`. Las migraciones, respaldos y tareas administrativas usan la conexión directa de `zomak_owner` desde otro proceso. [Administración y recuperación de Neon](postgresql-neon.md).

Para volver a SQLite, quita `DATABASE_URL` de `services/.env` y del entorno del proceso (`Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue` en PowerShell), y reinicia el backend con `ENVIRONMENT=development`. Los datos de ambos motores quedan en sus ubicaciones respectivas.

Reservas y escrituras se agrupan en transacciones. SQLite usa BEGIN IMMEDIATE para evitar asignaciones concurrentes; PostgreSQL bloquea la fila del restaurante durante asignaciones/transiciones. Los precios se calculan desde los productos del servidor.

Los identificadores UUID se generan en Python sin secuencias de base. El editor guarda HTML, CSS y JSON serializado como `TEXT`. Los centavos se guardan como enteros exactos. La revisión `0006_money_cents` amplía a `BIGINT` los precios y totales en PostgreSQL y conserva el `INTEGER` de 64 bits de SQLite. En PostgreSQL, reducir esas columnas a `INTEGER` fallará si existen importes fuera del rango de 32 bits. Las fechas de reserva usan horario de Ciudad de México y se devuelven en UTC. PostgreSQL almacena fechas con zona y SQLite devuelve fechas sin offset que la capa de serialización interpreta como UTC. La búsqueda usa `ilike` mediante SQLAlchemy. El orden y las coincidencias con acentos pueden depender del cotejamiento. [Rangos de enteros en PostgreSQL](https://www.postgresql.org/docs/17/datatype-numeric.html)

La unicidad de `(restaurant_id, id)` en mesas se declara en el ORM con el índice que ya crea `0002`. Las revisiones históricas conservan sus identificadores y contenido. La prueba de concurrencia observa el bloqueo de PostgreSQL con dos conexiones bajo `READ COMMITTED`. [Aislamiento de PostgreSQL](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED)

No se reemplaza ni se borra automáticamente una base de la beta Node anterior. El respaldo local de código/datos retirados, si existía, está en .migration-backup, ignorado por Git; migrar datos existentes requiere una importación revisada.

## Seguridad e interfaces

Contraseñas Argon2, sesiones opacas con hash y expiración, revocación al salir, permisos por rol y ámbito por restaurante. El transporte conserva la interfaz beta que usan las dos apps; la convergencia con el contrato compartido /api/v1 es una tarea separada y documentada en [contratos.md](contratos.md).

### Roles y administración de Equipo

| Rol | Ámbito y acceso | Puede crear en Equipo | Puede desactivar en Equipo |
| --- | --- | --- | --- |
| `platform_admin` · Administrador global | Todos los restaurantes. También puede crear restaurantes. | Propietario, Gerente, Mesero, Cocina | Gerente, Mesero, Cocina |
| `owner` · Propietario | Administración y operación de un restaurante, incluido editor, Zomak AI, visión y WebSocket. | Gerente, Mesero, Cocina | Gerente, Mesero, Cocina |
| `gerente` · Gerente | Conserva la administración y operación de su restaurante con autoridad limitada en Equipo. | Mesero, Cocina | Mesero, Cocina |
| `mesero` · Mesero | Servicio, pedidos, mesas, reservas y alertas de su restaurante. | — | — |
| `cocina` · Cocina | Consulta operativa y pasos de preparación de pedidos de su restaurante. | — | — |
| `customer` · Cliente | Cuenta pública y reservas propias. | — | — |

Equipo impide la autobaja y protege al propietario activo incluso frente al administrador global. Si queda un único gerente activo, la baja solo se permite cuando existe un propietario activo que puede encargarse de Equipo y de la operación. La API valida el rol y el restaurante en cada solicitud administrativa. Devuelve `403` si el rol es válido pero carece de permiso, `404` si el recurso no está en el ámbito consultado, `409` si ya existe un propietario activo o se intenta dejar al local sin responsable y `422` por datos inválidos.

Cada cuenta local pertenece a un solo restaurante. `0007_restaurant_owner` añade un índice único parcial en `users.restaurant_id` para filas activas de rol `owner`, tanto en PostgreSQL como en SQLite. El alta requiere un restaurante existente. La migración conserva usuarios, hashes y asignaciones, y permite que un restaurante siga temporalmente sin propietario. Los gerentes anteriores conservan su rol y sus permisos operativos. Solo cambia a quién pueden dar de alta o desactivar.

El downgrade a `0006_money_cents` requiere una conexión a la base y se bloquea si existe cualquier cuenta `owner`, activa o desactivada. Con cero propietarios retira el índice. No hay transferencia de propiedad, edición de roles, reactivación, recuperación de contraseña ni registro autónomo de restaurantes. Consulta la [guía de migración y validación manual](deployment.md#crear-y-validar-propietarios-en-gestión).

## Pruebas y migraciones

    uv run pytest -q
    uv run ruff check .
    uv run alembic check

Para una evolución de modelos, crea y revisa una revisión Alembic; no cambies la revisión inicial después de integrarla.

    uv run alembic revision --autogenerate -m descripcion
    uv run alembic upgrade head

### Pruebas de integración con PostgreSQL

Desde la raíz y con Compose activo, crea una base vacía reservada para pruebas. El nombre debe empezar con `zomak_test_`. Usa un nombre nuevo si ya existe.

```powershell
docker compose exec -T postgres createdb -U zomak_dev zomak_test_integration
$dbPassword = Read-Host 'Contraseña local de PostgreSQL' -AsSecureString
$encodedPassword = [Uri]::EscapeDataString([System.Net.NetworkCredential]::new('', $dbPassword).Password)
$env:ZOMAK_TEST_POSTGRES_URL = 'postgresql+psycopg://zomak_dev:{0}@127.0.0.1:5433/zomak_test_integration' -f $encodedPassword
Remove-Variable dbPassword, encodedPassword
Set-Location services
uv run --locked --no-sync pytest -q tests/test_postgres_integration.py
Remove-Item Env:ZOMAK_TEST_POSTGRES_URL
```

La fixture admite solo una URL de loopback con driver `psycopg`, puerto explícito, base `zomak_test_*` y sin parámetros de conexión. Comprueba el destino y que `public` esté vacío. Por cada prueba crea un esquema único, aplica Alembic en él, carga datos ficticios y al final elimina únicamente el esquema creado. El resto de las pruebas sigue usando SQLite temporal. Para ensayar un respaldo en otra base desechable, consulta la [guía de respaldo y restauración](deployment.md#respaldo-y-restauración-local).

Las pruebas de provisionamiento comienzan con el esquema vacío y ejecutan los comandos explícitamente. La suite comprueba hash y acceso del administrador, preservación de cuentas y roles existentes y la repetición del catálogo ficticio. Nunca apunta a `zomak_dev`.

## Visión

    uv run python -m restaurant_backend.cli vision-demo

El comando necesita API y datos demo activos. vision/rules.py evalúa observaciones; vision/adapters.py define la frontera del detector. DINO/SAM no se presenta como implementado: faltan pesos, runtime y validación. El video local se reproduce en el navegador sin subirse ni guardarse en la base.

Las dependencias opcionales de imagen se instalan con uv sync --extra vision. No son necesarias para la API ni para la demo guiada.
