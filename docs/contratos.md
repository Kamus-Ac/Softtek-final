# Contratos y compatibilidad entre proyectos

El contrato ejecutable de esta beta es el OpenAPI que genera FastAPI en http://127.0.0.1:3150/openapi.json. Sus entradas Pydantic y sus rutas son la fuente de verdad de la API en ejecución.

La migración de tecnologías conserva los prefijos /api, /public y el WebSocket /ws, las propiedades camelCase y los estados anteriores. Así no desaparecen los flujos ya conectados entre las apps.

Los archivos originales de contracts pertenecen al trabajo compartido del equipo y permanecen sin sobrescribir. Definen una propuesta /api/v1 que todavía no es intercambiable automáticamente con esta interfaz. No generes un cliente desde ese contrato esperando que funcione contra la API beta sin adaptación.

Antes de unificar: acordar nombres/estados, emitir el nuevo contrato, adaptar ambos consumidores y añadir pruebas de compatibilidad. La transición no debe hacerse moviendo archivos ni cambiando solo las URLs del frontend.

WebSocket: conectar, enviar un primer mensaje con token y restaurantId, recibir connected y después changed. Un evento invalida consultas; no autoriza escrituras desde el socket. Solo se publica después de confirmar la transacción SQL.
