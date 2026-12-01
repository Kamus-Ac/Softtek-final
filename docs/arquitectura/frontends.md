# Arquitectura y límites de responsabilidad

    apps/gestion/     Proyecto React/Next independiente
    apps/publica/     Proyecto React/Next independiente
    services/         Proyecto Python independiente
    contracts/        Contratos compartidos del equipo
    docs/             Guías, planes y decisiones
    scripts/          Orquestación local y pruebas de integración
    tests/            Pruebas que cruzan proyectos
    simulacion.1/     Fotogramas de demostración

Los frontends usan la separación app, features, components, lib, config/types y styles de la rama feat/publica-discovery. Se conserva su criterio de modularidad; no se importan sus mocks ni se reemplaza la integración real de reservas.

El backend usa un único entorno Python:

    services/src/restaurant_backend/
      api/             FastAPI, rutas, dependencias y WebSocket
      core/            Configuración, errores y seguridad
      database/        Modelos SQLAlchemy, sesiones y seed explícito
      schemas/         Entradas Pydantic
      services/        Casos de uso y reglas transaccionales
      vision/          Observaciones, reglas y adaptadores locales

Las migraciones viven en services/migrations; las pruebas Python, en services/tests. No hay servidores Node ni paquetes npm en services.

Las rutas HTTP validan entradas y permisos, llaman casos de uso y publican notificaciones solo después del commit SQL. La lógica de atención no depende del transporte ni del motor de detección.

Para trabajar por separado, asignen responsables de gestión, pública y services. Los cambios de contrato se proponen y revisan entre responsables; ninguna app debe duplicar reglas de negocio del servidor.
