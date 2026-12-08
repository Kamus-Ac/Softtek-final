# Beta funcional 0.3 — recorrido de prueba

Sigue el inicio de [README.md](README.md). Gestión, pública y backend se ejecutan desde sus tres proyectos independientes.

## Preparar la base de la demo (PostgreSQL)

Con dependencias instaladas, `npm run setup:env` resuelto y `docker compose up -d --wait postgres` en marcha, confirma que `DATABASE_URL` apunta a tu base local desechable y ejecuta desde `services/`:

    uv run --locked --no-sync alembic upgrade head
    uv run --locked --no-sync alembic check
    uv run --locked --no-sync python -m restaurant_backend.cli seed-demo
    uv run --locked --no-sync python -m restaurant_backend.cli seed-public-demo --confirm-demo

`alembic check` debe responder `No new upgrade operations detected` con el único head `0007_restaurant_owner`. `seed-demo` crea Casa Demo (`demo`, slug `casa-demo`) con las cuentas de abajo y su página **en borrador**: aparece en el directorio público después de publicarla en el paso 2 del recorrido. `seed-public-demo` añade dos restaurantes ya publicados y sin cuentas, útiles como segundo restaurante para comprobar aislamiento. Ambos comandos son idempotentes. No los ejecutes contra Neon.

Después, desde la raíz, `npm run dev` y comprueba que `http://127.0.0.1:3150/health` y `/ready` respondan 200.

## Accesos demo

Contraseña para todos: demo1234. Solo son cuentas locales de prueba:

- Gerente: admin@demo.local
- Mesero: mesero@demo.local
- Cocina: cocina@demo.local
- Plataforma: plataforma@demo.local
- Cliente, en la web pública: cliente@demo.local

## Recorrido

1. En gestión, revisa Configuración, Mesas, Menú y Equipo.
2. En Página digital, edita con GrapesJS, guarda, abre la vista previa y publica.
3. Abre la web pública. Busca Casa Demo, consulta su menú y reserva para una fecha futura dentro de su horario. Consulta disponibilidad y acepta el uso de datos.
4. La confirmación permite consultar y cancelar. La reserva aparece en gestión y el correo en Correos demo. Una cuenta de cliente permite ver sus propias reservas.
5. Para marcar llegada, crea una reserva dentro de los próximos 90 minutos y del horario de apertura; la mesa asignada debe estar libre.
6. En Mesas, toma un pedido. En Cocina pasa por Preparar y Listo para entregar; como mesero o gerente márcalo entregado. Solicita la cuenta y registra el cobro demo para liberar la mesa.
   - Para un cobro dividido o mixto, abre la ficha de la mesa: separa la cuenta, registra abonos en efectivo, tarjeta o transferencia e imprime la precuenta o el comprobante.
   - En Menú, sección Inventario, escribe existencias y pulsa Controlar existencias. Cada pedido las descuenta y una cancelación las devuelve. Con 0 el producto desaparece del pedido y de la carta pública.
   - En Reportes, el Corte de caja del día muestra ventas, devoluciones, cobros por método y ventas por producto y por persona. Se puede imprimir.
7. En Visión y zonas, dibuja al menos tres puntos y guarda. Simula Llegan comensales, Espera sin atención y Mesero atiende. Comprueba Alertas y Reportes.
8. Para probar offline, usa npm start, entra a Mesas y espera a que se active la PWA. Al desconectar y recargar, se conserva el último plano, sin permitir escrituras.

Las reservas duran 90 minutos y usan el horario de Ciudad de México. Correos, pagos e inferencia real mantienen los límites de [migracion.md](migracion.md).

## Visión en vivo con la fuente de prueba

El visor privado de **Visión y zonas** recibe cuadros de `services/vision/live.py`. Con la API en marcha y desde la raíz:

1. Inicia sesión como gerente y registra un dispositivo con el token de esa sesión en `BETA_VISION_TOKEN`: `python services/vision/bridge.py --restaurant demo register --name camara-demo`. La respuesta incluye el token del dispositivo; no lo guardes en Git.
2. Pon el token del dispositivo en `BETA_VISION_TOKEN` y publica la fuente de prueba: `python services/vision/live.py --source sample --frames simulacion.1/simulacion --fps 4 --api http://127.0.0.1:3150 --restaurant demo`. Agrega `--max-frames 25` para una corrida finita.
3. En Gestión el visor pasa a `live`. Al detener el productor pasa a `offline` cuando vence el TTL de 5 s.

Este modo muestra los cuadros originales sin máscaras. `--annotated-dir` reproduce máscaras SAM precalculadas y `--sam-pesos` ejecuta SAM 2.1 real; ambos dependen de archivos locales (`services/vision/data/`, pesos y entorno de SAM) que no se incluyen en Git. Presenta cada modo como lo que es: prueba, replay o inferencia real. Detalles en [services/vision/README.md](../services/vision/README.md).

## Pruebas automatizadas

    npm test
    npm run typecheck
    npm run lint
    npm run build
    npm run test:e2e

Los recorridos usan Edge y los puertos 13150/15174/15175; no detienen una instancia que ya esté funcionando en los puertos normales ni escriben en la base local.
