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

## Persistencia

Por defecto se usa services/data/beta.sqlite. Para PostgreSQL/Neon configura DATABASE_URL en services/.env usando el driver postgresql+psycopg://. Aplica las mismas migraciones antes de arrancar. Nunca subas la URL real.

Reservas y escrituras se agrupan en transacciones. SQLite usa BEGIN IMMEDIATE para evitar asignaciones concurrentes; PostgreSQL bloquea la fila del restaurante durante asignaciones/transiciones. Los precios se calculan desde los productos del servidor.

No se reemplaza ni se borra automáticamente una base de la beta Node anterior. El respaldo local de código/datos retirados, si existía, está en .migration-backup, ignorado por Git; migrar datos existentes requiere una importación revisada.

## Seguridad e interfaces

Contraseñas Argon2, sesiones opacas con hash y expiración, revocación al salir, permisos por rol y ámbito por restaurante. El transporte conserva la interfaz beta que usan las dos apps; la convergencia con el contrato compartido /api/v1 es una tarea separada y documentada en [contratos.md](contratos.md).

## Pruebas y migraciones

    uv run pytest -q
    uv run ruff check .
    uv run alembic check

Para una evolución de modelos, crea y revisa una revisión Alembic; no cambies la revisión inicial después de integrarla.

    uv run alembic revision --autogenerate -m descripcion
    uv run alembic upgrade head

## Visión

    uv run python -m restaurant_backend.cli vision-demo

El comando necesita API y datos demo activos. vision/rules.py evalúa observaciones; vision/adapters.py define la frontera del detector. DINO/SAM no se presenta como implementado: faltan pesos, runtime y validación. El video local se reproduce en el navegador sin subirse ni guardarse en la base.

Las dependencias opcionales de imagen se instalan con uv sync --extra vision. No son necesarias para la API ni para la demo guiada.
