# Proyecto web pública

**Raíz:** apps/publica. React, Next App Router y TypeScript estricto.

Desde esta carpeta:

    npm ci
    npm run dev

Abre http://127.0.0.1:5175. Requiere el backend Python en 3150. No necesita que gestión esté activa, salvo para administrar/publicar datos nuevos.

src/app compone rutas y metadatos. src/features agrupa discovery, restaurantes, autenticación, cuenta y reservas. Los controles reutilizables están en src/components, los modelos en src/types y los formatos/cliente HTTP en src/lib.

El directorio, las fichas, sus menús y el sitemap se generan en servidor desde la API, sin mocks ni dependencia del editor GrapesJS. Las reservas, la cuenta y la confirmación son componentes interactivos React.

## Rutas

- /: directorio y filtros.
- /{slug}: ficha, página publicada y reserva del restaurante.
- /cuenta: registro, acceso y reservas propias.
- /reserva/{id}?token=...: consulta privada y cancelación de una reserva.
- /sitemap.xml y /robots.txt: indexación; cuenta y confirmaciones no se indexan.

Los enlaces privados de reserva conservan el formato beta anterior. No los publiques, registres en analítica ni compartas capturas con el token visible.

## Configuración y comprobaciones

Usa .env.example como referencia. NEXT_PUBLIC_BETA_API es pública; BETA_API_URL configura el acceso de servidor a la API. Ningún secreto debe usar el prefijo NEXT_PUBLIC_.

    npm run lint
    npm run typecheck
    npm run build
    npm start
