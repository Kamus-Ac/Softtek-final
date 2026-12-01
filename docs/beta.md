# Beta funcional 0.3 — recorrido de prueba

Sigue el inicio de [README.md](README.md). Gestión, pública y backend se ejecutan desde sus tres proyectos independientes.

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
7. En Visión y zonas, dibuja al menos tres puntos y guarda. Simula Llegan comensales, Espera sin atención y Mesero atiende. Comprueba Alertas y Reportes.
8. Para probar offline, usa npm start, entra a Mesas y espera a que se active la PWA. Al desconectar y recargar, se conserva el último plano, sin permitir escrituras.

Las reservas duran 90 minutos y usan el horario de Ciudad de México. Correos, pagos e inferencia real mantienen los límites de [migracion.md](migracion.md).

## Pruebas automatizadas

    npm test
    npm run typecheck
    npm run lint
    npm run build
    npm run test:e2e

Los recorridos usan Edge y los puertos 13150/15174/15175; no detienen una instancia que ya esté funcionando en los puertos normales ni escriben en la base local.
