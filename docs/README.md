# Documentación técnica y de colaboración

Para localizar código, base de datos, pantallas, API, Three.js y pruebas, empieza por el **[mapa de arquitectura del proyecto](arquitectura/arquitectura-proyecto.md)**. Incluye un índice de búsqueda rápida, árboles de carpetas y el recorrido entre frontend, backend y SQL.

El repositorio contiene tres proyectos independientes:

| Proyecto                            | Carpeta      | Guía                      |
| ----------------------------------- | ------------ | ------------------------- |
| Gestión — React/Next/TypeScript     | apps/gestion | [Gestión](gestion.md)     |
| Web pública — React/Next/TypeScript | apps/publica | [Web pública](publica.md) |
| Backend y visión — Python           | services     | [Servicios](services.md)  |

## Inicio local conjunto

Requisitos: Node.js 24+, npm y [uv](https://docs.astral.sh/uv/getting-started/installation/). uv obtiene Python 3.12 si no está instalado. Desde la raíz de **Softtek-final**, en la rama que vayas a probar (la rama de trabajo de Gestión es feat/PWA-improvement):

    npm run setup
    npm start

El setup instala los tres entornos, aplica migraciones y carga datos demo de forma explícita e idempotente. No requiere Docker ni una cuenta de Neon. No lo ejecutes contra una base de producción.

npm start compila las apps y ejecuta Next y FastAPI. npm run dev inicia desarrollo con recarga. Ctrl+C detiene los procesos iniciados por ese comando.

- Gestión: http://127.0.0.1:5174
- Pública: http://127.0.0.1:5175
- API/Swagger: http://127.0.0.1:3150/docs

Los accesos y el recorrido están en [beta.md](beta.md). Los puertos de pruebas de navegador son distintos: 13150/15174/15175.

Para arrancar desde PowerShell con un intérprete administrado por uv ya instalado, usa:

```powershell
$env:RESTAURANT_PYTHON=(uv python find --managed-python --system 3.12).Trim()
$env:PYTHONPATH="$PWD\services\src;$PWD\services\.venv\Lib\site-packages"
npm.cmd run dev
```

`npm.cmd` evita que PowerShell intente ejecutar npm.ps1 cuando la política del equipo bloquea scripts. La ruta de Python se consulta en este equipo y no queda ligada al nombre de usuario de otra computadora. Ctrl+C detiene los servicios iniciados por el comando.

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
