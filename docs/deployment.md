# Configuración y arranque del backend FastAPI

Usa Python 3.12 y `uv`. Ejecuta los comandos desde `services/`, donde viven `.python-version`, `pyproject.toml` y `uv.lock`.

## Desarrollo local y pruebas

```sh
uv sync --locked
uv run --no-sync python -m restaurant_backend.cli serve --reload
```

El servidor local escucha en `127.0.0.1:3150`. `--port` permite elegir otro puerto local. Sin `DATABASE_URL` se usa la SQLite de desarrollo en `services/data/beta.sqlite`. Sigue la [guía de servicios](services.md) para preparar esa base por separado.

Los lanzadores de pruebas pueden usar `ENVIRONMENT=test`, un `DATABASE_URL` que apunte a una base aislada y `INITIALIZE_TEST_DATABASE=true`. Esta última opción crea el esquema y carga datos demo en esa base. Las pruebas automatizadas usan fixtures con SQLite temporal.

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
| `DATABASE_URL` | Secreto con URL PostgreSQL explícita, host y base de datos. Usa `postgresql+psycopg` y la configuración TLS de tu proveedor. |
| `PUBLIC_ORIGIN` | Origen HTTPS de Pública, usado para generar enlaces. |
| `CORS_ORIGINS` | Array JSON explícito con los orígenes de Pública y Gestión, por ejemplo `["https://publica.example.invalid","https://gestion.example.invalid"]`. Usa el origen canónico del navegador, sin barra final, ruta, comodín ni credenciales. |
| `INITIALIZE_TEST_DATABASE` | `false` u omitida. Está disponible únicamente en `ENVIRONMENT=test`. |
| `FORWARDED_ALLOW_IPS` | Opcional y leído del entorno del proceso. Solo utiliza una lista de IPs o CIDR de proxies verificados. |
| `GEMINI_API_KEY` | Opcional. Omítela para arrancar la demo con el editor manual y la generación deshabilitada. |

El arranque de producción solo inicia la API. Las migraciones y los seeds se ejecutarán por separado en un proceso controlado. Alembic comparte `Settings`. Si el trabajo de migración usa `ENVIRONMENT=production`, también debe proporcionar los orígenes requeridos y su propio `DATABASE_URL`. El productor de visión es independiente y se ejecuta localmente cuando se necesita.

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

En DEP-02 o DEP-03 queda por verificar con PostgreSQL real la autenticación con TLS, el esquema preparado por Alembic, `/ready` a través del pool de Neon y el comportamiento ante interrupciones y arranques en frío. Verifica también WSS y los encabezados del proxy desde Railway o Render.
