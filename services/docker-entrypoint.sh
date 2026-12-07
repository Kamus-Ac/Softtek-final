#!/bin/sh
# Arranque del contenedor de la API.
# Si MIGRATION_DATABASE_URL está definida, aplica `alembic upgrade head` con esa conexión
# (rol propietario, conexión directa) antes de servir, y la retira del entorno del servidor.
# Sin ella, solo arranca la API: las migraciones se ejecutan aparte, como indica docs/deployment.md.
set -eu

if [ -n "${MIGRATION_DATABASE_URL:-}" ]; then
    echo "Aplicando migraciones de Alembic antes de arrancar"
    DATABASE_URL="$MIGRATION_DATABASE_URL" python -m restaurant_backend.cli migrate
fi
unset MIGRATION_DATABASE_URL

exec python -m restaurant_backend.cli serve
