# DEP-07 · PostgreSQL en Neon

## Inventario y evidencia de cierre

El siguiente estado procede de las comprobaciones manuales reportadas por el operador. La revisión documental de DEP-07 no vuelve a conectar con Neon ni ejecuta los procedimientos de esta guía.

| Dato                    | Desarrollo                                            | Testing                            | Production                        |
| ----------------------- | ----------------------------------------------------- | ---------------------------------- | --------------------------------- |
| Proyecto y rama en Neon | No aplica                                             | `zomak-testing` / `testing`        | `zomak-production` / `production` |
| PostgreSQL              | 17.12 en Docker Compose                               | 18.7                               | 18.7                              |
| Base                    | `zomak_dev`, contenedor `zomak-postgres`, puerto 5433 | `zomak`                            | `zomak`                           |
| Región y plan           | Local                                                 | AWS US East 1, N. Virginia · Free  | AWS US East 1, N. Virginia · Free |
| Rol de administración   | Configurado localmente                                | `neondb_owner`                     | `zomak_owner`                     |
| Rol de FastAPI          | Configurado en `services/.env`                        | `neondb_owner` por conexión pooled | `zomak_app` por conexión pooled   |
| Alembic                 | `0007_restaurant_owner`                               | `inventory_0017`                   | `inventory_0017`                  |
| Tablas en `public`      | —                                                     | 38                                 | 38                                |

El 7 de diciembre de 2026 se migraron Testing y Production de `0007_restaurant_owner` a `inventory_0017`, cada uno con un snapshot previo `antes-migracion-0007-a-0017`. En Production se volvió a ejecutar el bloque de permisos de `zomak_app`: tiene lectura y escritura en las 37 tablas de la aplicación, solo lectura en `alembic_version` y no puede crear objetos en `public`.

En Testing, el cómputo pasa a cero tras cinco minutos de inactividad y la ventana de restauración reportada es de seis horas. Confirma los valores de Production en la consola durante la operación de ese entorno. Los dos proyectos conservan un administrador global inicial y dos restaurantes ficticios. La base de desarrollo sigue usando su configuración local.

| Entorno                 | Comprobaciones manuales reportadas                                                                                                                                                                                                    | Pendientes o alcance                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Ambos proyectos de Neon | `alembic heads` y `alembic current` en `0007_restaurant_owner`. Pasaron `alembic upgrade head` y `alembic check` sin operaciones nuevas. Se contaron 23 tablas por SQL.                                                               | La ejecución reportada no requirió cambios en las migraciones para PostgreSQL 18.7.                                                        |
| Testing                 | Conexiones directa con SQLAlchemy/Psycopg y pooled, `/health` en `ok`, `/ready` en `ready`, inicio de sesión del administrador y validación funcional general de Gestión y Pública con Neon. Gemini estaba desactivado.               | La evidencia es general y no identifica todos los flujos probados individualmente.                                                         |
| Production              | Conexiones directa con `zomak_owner` y pooled con `zomak_app`, dos restaurantes y un usuario consultados, `/health` en `ok`, `/ready` en `ready`, `UPDATE` de ambos restaurantes con `ROLLBACK` y auditoría de permisos en 23 tablas. | `has_table_privilege` confirma los grants de `INSERT` y `DELETE`. Falta probar cada operación con `zomak_app` sobre un fixture desechable. |

La prueba funcional general de Testing usó `neondb_owner`. Para validar el rol restringido de Production, reproduce sus grants en un destino desechable y usa ese rol para las pruebas de escritura.

## Administración, migraciones y provisionamiento

El responsable de base de datos del equipo ya tiene acceso administrativo a Testing y Production. Los demás desarrolladores usan su base local o credenciales individuales de Testing con los permisos necesarios. Las revisiones se prueban primero en local y se aplican mediante Alembic en una intervención coordinada. [Configuración y acceso del equipo](team-onboarding.md#compartir-neon-testing-sin-exponer-production).

Usa la conexión **directa** del rol administrador correspondiente en una sesión separada de FastAPI. Desde `services/`, inyecta `DATABASE_URL` solo en el proceso de mantenimiento, con el driver `postgresql+psycopg` y los parámetros TLS proporcionados para ese endpoint. Conserva `services/.env` para desarrollo. Si usas `ENVIRONMENT=production`, proporciona también `PUBLIC_ORIGIN` y `CORS_ORIGINS` según la guía. Antes de una intervención, verifica proyecto, rama, base y rol con el destino seleccionado en Neon Console y con `SELECT current_database(), current_user;`. Los proyectos de Neon comparten el nombre de base, por lo que ese nombre por sí solo no distingue los destinos.

Para una futura revisión autorizada, toma un respaldo y comprueba la revisión de origen. Ejecuta las órdenes una por una y detente ante cualquier error. Comprueba los grants después de aplicar la migración y antes de promover un build. [Configuración de FastAPI](deployment.md#producción).

```powershell
uv run --locked --no-sync alembic heads
uv run --locked --no-sync alembic current
uv run --locked --no-sync alembic upgrade head
uv run --locked --no-sync alembic current
uv run --locked --no-sync alembic check
```

El provisionamiento ya se completó en ambos entornos. En una instalación nueva y migrada, el CLI dispone de `bootstrap-admin --name --email` y `seed-public-demo --confirm-demo`. El primero solicita una contraseña aleatoria y exclusiva de 16 a 256 caracteres dos veces, con entrada oculta. Guárdala en un gestor y evita pasarla por argumentos o variables de CI. Ninguno de estos comandos forma parte del arranque. [Comandos completos de provisionamiento](deployment.md#provisionar-una-instalación-de-demostración).

## Rol de aplicación de Production

Conéctate directamente a `zomak` como `zomak_owner`. Para una instalación nueva, crea el rol una sola vez, sin asignarle membresías. Los atributos del rol son distintos de los permisos efectivos sobre cada objeto. En un entorno existente audita los permisos antes de aplicar cambios.

```sql
CREATE ROLE zomak_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS;
```

Una vez aplicado el esquema inicial, ejecuta el siguiente bloque con el propietario de los objetos. Concede lectura en las tablas de aplicación y en `alembic_version`, escritura ordinaria solo en las de aplicación y acceso a las secuencias de `public`. El bloque no concede `CREATE`, `TRUNCATE` ni permisos con opción de delegación.

```sql
BEGIN;
GRANT CONNECT ON DATABASE zomak TO zomak_app;
GRANT USAGE ON SCHEMA public TO zomak_app;

DO $grants$
DECLARE
  app_table record;
BEGIN
  FOR app_table IN
    SELECT tablename
    FROM pg_catalog.pg_tables
    WHERE schemaname = 'public' AND tablename <> 'alembic_version'
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO zomak_app',
      app_table.tablename
    );
  END LOOP;
END;
$grants$;

REVOKE ALL PRIVILEGES ON TABLE public.alembic_version FROM zomak_app;
GRANT SELECT ON TABLE public.alembic_version TO zomak_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO zomak_app;
COMMIT;
```

Después de cada migración, revisa las tablas y secuencias nuevas, recreadas o con cambio de propietario. Concede permisos por objeto tras confirmar que pertenece a la aplicación. Para una tabla futura usa `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.nombre_tabla TO zomak_app;`. Para una secuencia usa `GRANT USAGE, SELECT ON SEQUENCE public.nombre_secuencia TO zomak_app;`. Verifica de nuevo el catálogo. Evita un grant de escritura por defecto para todas las tablas y cualquier escritura sobre `alembic_version`. Los permisos por defecto de PostgreSQL se aplican según el rol que crea objetos y no ajustan objetos existentes. [Privilegios por defecto de PostgreSQL 18](https://www.postgresql.org/docs/18/sql-alterdefaultprivileges.html).

Ejecuta estas consultas para revisar atributos y permisos efectivos, incluidos los heredados de otros roles o de `PUBLIC`.

```sql
SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
FROM pg_roles WHERE rolname = 'zomak_app';

SELECT EXISTS (
  SELECT 1 FROM pg_roles
  WHERE rolname = 'neon_superuser'
    AND pg_has_role('zomak_app'::regrole::oid, oid, 'MEMBER')
) AS miembro_de_neon_superuser,
has_database_privilege('zomak_app', current_database(), 'CONNECT') AS puede_conectar,
has_schema_privilege('zomak_app', 'public', 'USAGE') AS puede_usar_esquema,
has_schema_privilege('zomak_app', 'public', 'CREATE') AS puede_crear_en_esquema;

SELECT c.relname,
  has_table_privilege('zomak_app', c.oid, 'SELECT') AS puede_leer,
  has_table_privilege('zomak_app', c.oid, 'INSERT') AS puede_insertar,
  has_table_privilege('zomak_app', c.oid, 'UPDATE') AS puede_actualizar,
  has_table_privilege('zomak_app', c.oid, 'DELETE') AS puede_eliminar,
  has_table_privilege('zomak_app', c.oid, 'TRUNCATE') AS puede_truncar,
  has_table_privilege('zomak_app', c.oid, 'REFERENCES') AS puede_referenciar,
  has_table_privilege('zomak_app', c.oid, 'TRIGGER') AS puede_crear_triggers,
  has_table_privilege('zomak_app', c.oid, 'MAINTAIN') AS puede_mantener
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY c.relname;

SELECT c.relname,
  has_sequence_privilege('zomak_app', c.oid, 'USAGE') AS puede_usar,
  has_sequence_privilege('zomak_app', c.oid, 'SELECT') AS puede_leer,
  has_sequence_privilege('zomak_app', c.oid, 'UPDATE') AS puede_fijar_valor
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'S'
ORDER BY c.relname;
```

El resultado reportado para Production es `CONNECT` y `USAGE`, sin `CREATE` en `public` ni membresía en `neon_superuser`. Las 22 tablas de aplicación permiten `SELECT`, `INSERT`, `UPDATE` y `DELETE`. `alembic_version` permite solo `SELECT`. Las secuencias existentes tienen `USAGE` y `SELECT` concedidos. Si una auditoría futura encuentra permisos efectivos adicionales, identifica su origen antes de ajustar una membresía o un grant de `PUBLIC`. El aislamiento entre restaurantes depende de la autorización y los filtros de FastAPI. Estos grants cubren las tablas completas y el despliegue actual no aplica RLS por restaurante.

### Incidencia de contraseña

En el caso reportado, el rol creado por SQL inicialmente carecía de contraseña. Neon rechazó `psql \password` porque recibió un verificador SCRAM generado por el cliente, mientras que el servicio necesitaba la contraseña original. **Reset password** tampoco funcionó inicialmente desde Neon Console porque el rol aún no tenía contraseña. El operador estableció una contraseña temporal aleatoria mediante `ALTER ROLE`, luego la restableció desde la consola y verificó la conexión pooled con la contraseña definitiva.

Si la incidencia se repite durante una intervención autorizada, usa una sesión directa con TLS y entrada protegida para el primer `ALTER ROLE`. Evita introducir el secreto en argumentos, archivos SQL, el historial o una sesión con transcripción o registro de sentencias sensibles. Retira la contraseña temporal y guarda la definitiva en el gestor autorizado. Actualiza la variable del consumidor y comprueba una conexión nueva tras cada rotación.

## Respaldos y recuperación

El operador usó `postgres:18-alpine`, con `pg_dump` y `pg_restore` 18.7. Ambos archivos se guardaron fuera del repositorio en `$env:USERPROFILE\zomak-backups`, en formato CUSTOM, con gzip y las opciones `--no-owner` y `--no-privileges`. En formato de archivo, la supresión de propietarios debe aplicarse en `pg_restore`. Repite también `--no-privileges` al restaurar. [pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/18/app-pgrestore.html).

| Origen     | Archivo reportado                                  | Verificación reportada                                                                                                                                                              |
| ---------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Testing    | 52 805 bytes, 131 entradas de catálogo y 23 tablas | Restauración completa en un contenedor PostgreSQL 18 sin red ni puertos publicados. `pg_restore` terminó con código 0. Se recuperaron la revisión de Alembic y los datos iniciales. |
| Production | 52 569 bytes, 131 entradas de catálogo y 23 tablas | `pg_dump` terminó con código 0, se leyó el catálogo con `pg_restore --list` y se generó SHA256. La restauración completa de este archivo está pendiente.                            |

### Crear y verificar un respaldo

Para una ejecución futura, verifica primero el endpoint directo y el rol administrador en la consola. Usa un directorio local protegido por permisos del sistema y cifrado. El siguiente ejemplo se ejecuta en PowerShell con Docker y pide la contraseña mediante el diálogo de `pg_dump`. Conserva las opciones de TLS y channel binding del destino si la consola indica otros valores. Comprueba la versión de las herramientas si cambió la imagen asociada a la etiqueta.

```powershell
$backupDir = Join-Path $env:USERPROFILE 'zomak-backups'
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
$image = 'postgres:18-alpine'
$neonHost = Read-Host 'Host directo del proyecto y la rama verificados'
$neonAdmin = Read-Host 'Rol administrativo del entorno'
$archive = 'zomak-{0}.dump' -f [Guid]::NewGuid().ToString('N')
$archivePath = Join-Path $backupDir $archive

docker run --rm -it --mount "type=bind,source=$backupDir,target=/backups" `
  -e PGSSLMODE=require -e PGCHANNELBINDING=require $image `
  pg_dump --host $neonHost --port 5432 --username $neonAdmin --dbname zomak `
  --password --format=custom --compress=gzip --no-owner --no-privileges `
  --file "/backups/$archive"
if ($LASTEXITCODE -ne 0) { throw 'Falló pg_dump. Conserva el último respaldo válido.' }

docker run --rm --network none --mount "type=bind,source=$backupDir,target=/backups,readonly" `
  $image pg_restore --list "/backups/$archive"
if ($LASTEXITCODE -ne 0) { throw 'El catálogo del respaldo no pudo leerse.' }

(Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash |
  Set-Content -LiteralPath "$archivePath.sha256"
```

Anota entorno, rama, revisión y fecha UTC en el inventario privado. Conserva la huella de referencia en un registro protegido y compárala después de copiar el archivo y antes de restaurarlo. `pg_restore --list` lee el catálogo. Para verificar que el esquema y los datos pueden reconstruirse se necesita una restauración completa. Guarda una copia cifrada independiente del equipo y limita el acceso, ya que el dump contiene datos y también puede contener hashes de autenticación. No subas el archivo a Git ni a chats o tickets. Para una demo con actividad, programa un respaldo semanal y antes de migraciones, cargas o cambios de privilegios. Si perder una semana de cambios es inaceptable, reduce el intervalo y documenta la retención. Ensaya regularmente la restauración, incluida la del archivo de Production.

### Ensayar una restauración aislada

Usa el archivo local y su SHA256 de referencia. El ejemplo parte de una base vacía en un contenedor nuevo. `trust` se limita a ese contenedor temporal sin red ni puertos publicados. Evita `--clean` y cualquier destino Neon o `zomak_dev` en el ensayo.

```powershell
$expected = (Get-Content -LiteralPath "$archivePath.sha256" -Raw).Trim()
if ((Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash -ne $expected) {
    throw 'La huella SHA256 no coincide.'
}

$restoreName = 'zomak-restore-' + [Guid]::NewGuid().ToString('N')
docker run --rm -d --network none --name $restoreName `
  -e POSTGRES_USER=zomak_owner -e POSTGRES_DB=zomak `
  -e POSTGRES_HOST_AUTH_METHOD=trust `
  --mount "type=bind,source=$backupDir,target=/backups,readonly" $image
if ($LASTEXITCODE -ne 0) { throw 'El contenedor de ensayo no arrancó.' }

try {
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        docker exec $restoreName pg_isready -q -h 127.0.0.1 -U zomak_owner -d zomak
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($attempt -eq 30) { throw 'PostgreSQL no quedó listo.' }

    docker exec $restoreName pg_restore -U zomak_owner -d zomak `
      --single-transaction --exit-on-error --no-owner --no-privileges "/backups/$archive"
    if ($LASTEXITCODE -ne 0) { throw 'Falló la restauración aislada.' }

    docker exec $restoreName psql -X -v ON_ERROR_STOP=1 -U zomak_owner -d zomak `
      -c 'SELECT version_num FROM public.alembic_version' `
      -c "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'" `
      -c 'SELECT count(*) FROM public.restaurants' -c 'SELECT count(*) FROM public.users'
    if ($LASTEXITCODE -ne 0) { throw 'Fallaron las comprobaciones de la base restaurada.' }
} finally {
    docker stop $restoreName
}
```

Compara la revisión, el número de tablas y los recuentos con el inventario del archivo. Para recuperar un entorno real crea primero la base vacía y el rol administrativo aprobado. Restaura con ese propietario y vuelve a crear el rol de ejecución, la contraseña y los grants de esta guía. El dump es de una base y no reconstruye los roles globales ni los grants omitidos. Comprueba el propietario de los objetos, la matriz de permisos, las secuencias y la conexión pooled antes de entregar el servicio. [Concesión y revisión de privilegios](#rol-de-aplicación-de-production).

## Handoff a Railway

Configura exclusivamente la conexión **pooled de `zomak_app`** como `DATABASE_URL` en el FastAPI de Production. Usa el prefijo `postgresql+psycopg://` y conserva el nombre de base, el escape de los componentes y las opciones TLS de Neon. La conexión **directa de `zomak_owner`** corresponde al proceso separado de administración, migraciones y respaldos. Mantén `INITIALIZE_TEST_DATABASE=false` u omitida, un worker y una réplica, y deja Gemini deshabilitado durante el primer arranque. El start usa `serve` y no ejecuta Alembic ni seeds. [Configuración del backend](deployment.md#producción).

La revisión estática del código no encontró un requisito de DDL para FastAPI en operación normal. [Database](../services/src/restaurant_backend/database/session.py) usa Psycopg y `pool_pre_ping`. La sonda de esquema solo resuelve tablas y columnas del ORM mediante lecturas y usa un timeout de sentencia local a la transacción en PostgreSQL. [FastAPI](../services/src/restaurant_backend/api/main.py) reserva la creación de tablas y la carga automática para `ENVIRONMENT=test`. [El CLI](../services/src/restaurant_backend/cli.py) fija un worker en producción. Los permisos declarados de `zomak_app` cubren esas necesidades. `/ready` no certifica la revisión de Alembic ni los permisos de escritura.

En DEP-08 falta levantar el servicio con los secretos y orígenes previstos, verificar `/health`, `/ready`, HTTPS y WSS, y observar conexiones repetidas y el primer acceso tras inactividad. PostgreSQL en producción tiene un límite de conexión de 3 s, de espera de pool de 2 s y un plazo externo de 4 s para `/ready`. El motor conserva la configuración predeterminada de `prepare_threshold`. La compatibilidad de consultas preparadas depende del pooler y libpq, por lo que conviene probar tráfico sostenido con la imagen que usará Railway. Completa también las pruebas pendientes de `INSERT` y `DELETE` en un destino desechable con grants equivalentes, y la restauración aislada del respaldo de Production. [Prepared statements de Psycopg](https://www.psycopg.org/psycopg3/docs/advanced/prepare.html).
