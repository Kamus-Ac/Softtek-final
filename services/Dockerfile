# Imagen de la API FastAPI para el hosting de la demo (Railway, Render u otro proveedor con Docker).
# Contexto de build: services/. Solo instala dependencias de ejecución; la visión corre en el equipo local.
FROM python:3.12-slim

RUN pip install --no-cache-dir --disable-pip-version-check "uv>=0.11,<0.12"

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_NO_CACHE=1 \
    PATH="/app/services/.venv/bin:$PATH" \
    ENVIRONMENT=production \
    RECORDINGS_DIRECTORY=/data/recordings \
    UPLOADS_DIRECTORY=/data/uploads

WORKDIR /app/services

# Capa de dependencias: solo cambia con pyproject.toml o uv.lock.
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project

COPY alembic.ini docker-entrypoint.sh ./
COPY migrations ./migrations
COPY src ./src
RUN uv sync --locked --no-dev \
    && chmod 0755 docker-entrypoint.sh \
    && useradd --system --uid 10001 --home-dir /app zomak \
    && mkdir -p /data/recordings /data/uploads \
    && chown -R zomak /data

USER zomak

# El proveedor inyecta PORT; el CLI exige que exista en producción.
EXPOSE 8080
ENTRYPOINT ["./docker-entrypoint.sh"]
