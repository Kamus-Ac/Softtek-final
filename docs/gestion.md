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
