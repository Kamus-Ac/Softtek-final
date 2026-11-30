# Restaurant Platform

Plataforma para conectar la operación de un restaurante con su página digital y el monitoreo de atención en mesas.

El personal administra mesas, menú, equipo, pedidos y cocina desde una aplicación de gestión. Los comensales descubren restaurantes, consultan sus menús y reservan desde la web pública. Cada restaurante puede diseñar y publicar su página con GrapesJS; el backend mantiene la información operativa y distribuye las actualizaciones en tiempo real.

## Tres partes, un mismo flujo

- **Gestión:** aplicación React/Next.js para gerentes, meseros, cocina y administración de la plataforma.
- **Web pública:** aplicación React/Next.js con directorio y fichas renderizados en servidor, reservas y cuentas de clientes.
- **Servicios:** proyecto Python con FastAPI, SQLAlchemy, migraciones Alembic, autenticación, reglas de negocio, WebSocket y módulo de visión local.

Las aplicaciones están en apps/gestion y apps/publica. El backend está en services. Cada proyecto tiene sus propias dependencias, configuración y comprobaciones.

## Qué permite probar la beta

Configurar un restaurante y su equipo; publicar su página digital; recibir, consultar y cancelar reservas; tomar pedidos y seguirlos en cocina; registrar entrega, cuenta y cobro de prueba; calibrar zonas de mesas; revisar alertas, reportes y el último plano guardado sin conexión.

Los datos usan SQL: SQLite permite trabajar localmente y PostgreSQL se configura por variable de entorno. El correo se conserva en una bandeja de demostración y el cobro es un registro de prueba, sin pagos reales. La visión guiada funciona con los fotogramas incluidos; la inferencia automática de Grounding DINO/SAM todavía requiere su implementación y validación.

## Documentación

Las instrucciones para instalar, ejecutar, probar y trabajar por separado están en [docs/README.md](docs/README.md). Los planes y acuerdos técnicos también se conservan en docs. Los contratos compartidos del equipo permanecen en contracts.
