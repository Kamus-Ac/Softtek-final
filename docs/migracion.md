# Migración Beta 0.3

Se eliminaron la carpeta contenedora beta, los frontends Vite/DOM imperativo y los servidores Node del árbol activo. Quedan dos apps React/Next con TypeScript estricto y un proyecto Python para todo el backend.

Los planes originales se conservan como antecedentes; esta guía y las guías de cada proyecto describen el estado actual. No es una afirmación de que todas las tecnologías previstas en esos planes estén terminadas.

## Conservado

Roles/aislamiento, menú y equipo, mesas, pedidos/cocina, cuenta/cobro demo, reservas y cuentas, GrapesJS con borradores/historial/publicación, visión guiada, zonas/fuentes, alertas, reportes, correo demo y plano offline.

Se mantienen los 25 fotogramas y los contratos compartidos. El código anterior sigue recuperable en Git; los respaldos locales de transición están ignorados y no se publican.

## Pendientes explícitos

- Inferencia real Grounding DINO/SAM y evaluación de video.
- Correos externos y pagos reales.
- Unificación del contrato beta con /api/v1.
- Endurecimiento de producción, incluyendo transporte de sesión/reserva, límites distribuidos y seguridad de despliegue.
- Validación contra una instancia real de PostgreSQL/Neon y despliegue final.

SQLite local y PostgreSQL usan SQLAlchemy/Alembic. Una compilación o las pruebas SQLite no certifican el funcionamiento de una instancia Neon que todavía no se ha configurado.
