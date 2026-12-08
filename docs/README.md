# Documentación técnica y de colaboración

Para localizar código, base de datos, pantallas, API, Three.js y pruebas, empieza por el **[mapa de arquitectura del proyecto](arquitectura/arquitectura-proyecto.md)**. Incluye un índice de búsqueda rápida, árboles de carpetas y el recorrido entre frontend, backend y SQL.

**develop es la rama que reúne las funcionalidades vigentes.** Crea las ramas de trabajo desde develop y dirige su integración a esa rama. El [registro de integración](integracion-develop.md) detalla los historiales conciliados, la compatibilidad de bases PWA anteriores y sus comprobaciones.

El repositorio contiene tres proyectos independientes:

| Proyecto                            | Carpeta      | Guía                      |
| ----------------------------------- | ------------ | ------------------------- |
| Gestión — React/Next/TypeScript     | apps/gestion | [Gestión](gestion.md)     |
| Web pública — React/Next/TypeScript | apps/publica | [Web pública](publica.md) |
| Backend y visión — Python           | services     | [Servicios](services.md)  |

La [guía de despliegue](deployment.md) documenta los dos proyectos de Vercel y la configuración de FastAPI. La [guía paso a paso](hosting-paso-a-paso.md) y la [guía de hosting de la demo](hosting-demo.md) resumen los pasos para publicar API, Gestión y Pública.

## Inicio local conjunto

Para desarrollo de equipo, sigue la [guía de incorporación](team-onboarding.md). Desde la raíz, `npm run setup:env` prepara los archivos de configuración local faltantes con PostgreSQL. En Windows PowerShell usa `npm.cmd run setup:env`.

Para una demo SQLite desechable, usa Node.js 24.x, npm y [uv](https://docs.astral.sh/uv/getting-started/installation/). uv obtiene Python 3.12 si no está instalado. Confirma que FastAPI usará la instancia local de SQLite antes de ejecutar el setup de la demo desde la raíz.

    npm run setup
    npm start

El setup instala los tres entornos, aplica migraciones y carga datos demo de forma explícita e idempotente. No requiere Docker ni una cuenta de Neon. No lo ejecutes contra una base de producción.

npm start compila las apps y ejecuta Next y FastAPI. npm run dev inicia desarrollo con recarga. Ctrl+C detiene los procesos iniciados por ese comando.

- Gestión: http://127.0.0.1:5174
- Pública: http://127.0.0.1:5175 (directorio de restaurantes en `/`, landing para negocios en `/business`)
- API/Swagger: http://127.0.0.1:3150/docs

Los accesos y el recorrido están en [beta.md](beta.md). Los puertos de pruebas de navegador son distintos: 13150/15174/15175.

Para arrancar desde PowerShell con un intérprete administrado por uv ya instalado, usa:

```powershell
$env:RESTAURANT_PYTHON=(uv python find --managed-python --system 3.12).Trim()
$env:PYTHONPATH="$PWD\services\src;$PWD\services\.venv\Lib\site-packages"
npm.cmd run dev
```

`npm.cmd` evita que PowerShell intente ejecutar npm.ps1 cuando la política del equipo bloquea scripts. La ruta de Python se consulta en este equipo y no queda ligada al nombre de usuario de otra computadora. Ctrl+C detiene los servicios iniciados por el comando.

Si los servidores arrancan pero al entrar aparece `sqlite3.OperationalError: no such table: users`, falta preparar la base seleccionada. `npm.cmd run dev` inicia los procesos; no aplica migraciones ni crea usuarios. Detén el arranque con Ctrl+C y, con las variables Python del bloque anterior, prepara la base local de desarrollo una vez:

```powershell
& $env:RESTAURANT_PYTHON -m restaurant_backend.cli migrate
& $env:RESTAURANT_PYTHON -m restaurant_backend.cli seed-demo
npm.cmd run dev
```

La migración actualiza el esquema y la carga demo crea Casa Demo y sus accesos si no existen. Para entrar como gerente: `admin@demo.local`, contraseña `demo1234`. La base SQLite predeterminada está en `services/data/beta.sqlite`; si configuraste `DATABASE_URL`, los comandos usan esa otra base. Ejecuta esta preparación únicamente sobre tu entorno local de desarrollo. Que `/health` responda no comprueba que la base tenga tablas ni usuarios.

### Todo a la vez (API, Gestión, Pública y visión)

1. Base local preparada (PostgreSQL de Compose o SQLite, nunca Neon de producción) con `migrate` y `seed-demo`.
2. Terminal 1, desde la raíz: `npm run dev` (en PowerShell `npm.cmd run dev`). Levanta FastAPI (3150), Gestión (5174) y Pública (5175) con la landing de negocios en `/business`; no hay un frontend adicional.
3. Terminal 2: piloto de visión con la API ya en marcha, siguiendo [beta.md, sección de visión](beta.md): registrar el dispositivo con `services/vision/bridge.py` y publicar cuadros con `services/vision/live.py --source sample ...`. Se ve en Gestión, en **Visión y zonas**.
4. Recorrido rápido: `http://127.0.0.1:5175/business` → `http://127.0.0.1:5175/` (directorio) → ficha y reserva → Gestión con `admin@demo.local` / `demo1234`.

Para recorrer Gestión con un restaurante precargado y una base separada: **npm.cmd run simulation** en PowerShell. Consulta [simulación de Gestión](simulacion-gestion.md) para accesos, estados disponibles, repetición y límites.

## Trabajo independiente

Cada integrante modifica su proyecto y ejecuta sus comprobaciones antes de proponer integración. Los frontends se comunican exclusivamente por HTTP/WebSocket con services, nunca leyendo su base ni importando código Python. Cambiar una respuesta requiere coordinar los tres consumidores y actualizar el contrato ejecutable.

- [Arquitectura y límites entre proyectos](arquitectura/frontends.md)
- [Plan de Gestión para Brandon](plan-gestion-brandon.md)
- [Tareas y avance de Gestión](<Tasks gestion.md>)
- [Contrato de ejecución y compatibilidad](contratos.md)
- [Plan compartido original](plan-equipo.md)
- [Plan de desarrollo y decisiones](plan-desarrollo.md)
- [Migración y límites pendientes](migracion.md)
- [Pendientes y guía para retomar](PENDIENTES.txt)

## Verificación conjunta

    npm test
    npm run typecheck
    npm run lint
    npm run format:check
    npm run build
    npm run test:e2e

Las pruebas de navegador usan Microsoft Edge y una base SQL temporal aislada en services/data, ignorada por Git. El comando test:e2e compila para sus puertos de prueba; después usa npm start para regenerar la configuración local normal.

Si Windows bloquea únicamente el lanzador de Python de .venv, el arranque y las pruebas aceptan `RESTAURANT_PYTHON` con la ruta absoluta de un intérprete instalado y permitido. Debe disponer de las dependencias de services. Para usar las de .venv mediante `PYTHONPATH`, el intérprete debe ser de la misma versión y arquitectura; incluir services/src y services/.venv/Lib/site-packages. No desactivar las políticas de seguridad ni versionar rutas personales. Esta alternativa no cambia los comandos de uv del setup.

No se versionan archivos .env, bases locales, entornos virtuales, dependencias ni compilaciones.
