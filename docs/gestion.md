# Proyecto gestión

**Raíz:** apps/gestion. React, Next App Router y TypeScript estricto, siguiendo la organización de feat/publica-discovery.

Desde esta carpeta:

    npm ci
    npm run dev

Abre http://127.0.0.1:5174. El backend Python debe estar activo en 3150; no hace falta iniciar la web pública para desarrollar mesas, pedidos o cocina. Copia .env.example a .env.local solo si necesitas cambiar las direcciones públicas.

## Carpetas

- src/app: rutas, layout, metadatos y composición.
- src/features: mesas, pedidos/cocina, reservas, menú, equipo, restaurantes, reportes, alertas, correo, visión y editor.
- src/components/ui: controles, paneles y diálogos reutilizables.
- src/lib: cliente HTTP y formatos.
- src/config: navegación y permisos de presentación.
- src/types: modelos del contrato consumido.
- public: manifest, icono y service worker del plano offline.

Las pantallas son componentes React reales; no montan el frontend anterior mediante innerHTML. GrapesJS administra únicamente su propio lienzo. El backend es la autoridad de permisos, precios y transiciones.

## Comprobaciones

    npm run lint
    npm run typecheck
    npm run build

Para servir la compilación: npm start. La PWA se habilita en producción local, no en desarrollo. Solo permite consultar el último plano guardado: las escrituras siguen requiriendo conexión.

## Resumen operativo

Resumen tiene su propia sección en src/features/dashboard y no modifica los cálculos de Reportes ni los contratos del backend.

- Ocupación, pedidos activos y alertas pendientes son estados de la consulta. Ventas y reservas son acumulados de todo el historial disponible, no indicadores del día. Ventas usa centavos de pedidos pagados y muestra MXN; es un registro demo, no una transacción bancaria. Primera atención es un promedio acumulado en segundos; null se muestra como Sin datos.
- Los pendientes abren y enfocan su elemento en Mesas, Pedidos, Reservas o Alertas. Se muestran hasta cuatro por grupo; las reservas aún confirmadas incluyen fechas pasadas. La API de eventos devuelve como máximo los últimos 100, por lo que esta lista no sustituye al total del reporte.
- Cada recurso conserva su hora de consulta válida, presentada en CDMX. Son peticiones independientes, no un corte SQL atómico. No confundir la hora de consulta del navegador con la hora de un evento del servidor.
- Se actualiza al entrar, por eventos WebSocket, al recuperar conexión, manualmente y cada 30 segundos mientras la pestaña es visible. Las solicitudes tienen un máximo de diez segundos y se cancelan al salir o cambiar de restaurante.
- Ante un error parcial, los otros grupos siguen disponibles. Los datos anteriores conservan su fecha y aviso; si nunca hubo una respuesta válida, se muestra no disponible, nunca cero ni una lista vacía inventada. Cero y una lista vacía solo se muestran después de una respuesta válida.
- Sin conexión conserva únicamente lo que ya estaba en memoria en Resumen y deshabilita su actualización. Recargar offline sigue el comportamiento de la PWA existente: consulta del último plano guardado, no un reporte offline persistente ni escrituras offline.

Pruebas de esta sección: tests/gestion-summary.spec.js. Desde la raíz, npm run test:e2e incluye esas pruebas y el recorrido beta compartido, usando una base temporal aislada.
