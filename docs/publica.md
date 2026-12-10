# Proyecto web pública

**Raíz:** apps/publica. React, Next App Router y TypeScript estricto.

Desde esta carpeta:

    npm ci
    npm run dev

Abre http://127.0.0.1:5175. Requiere el backend Python en 3150. No necesita que gestión esté activa, salvo para administrar/publicar datos nuevos.

src/app compone rutas y metadatos. src/features agrupa discovery, restaurantes, autenticación, cuenta y reservas. Los controles reutilizables están en src/components, los modelos en src/types y los formatos/cliente HTTP en src/lib.

El directorio, las fichas, sus menús y el sitemap se generan en servidor desde la API, sin mocks ni dependencia del editor GrapesJS. Las reservas, la cuenta y la confirmación son componentes interactivos React.

## Rutas

- /: directorio Zomak-Go (diseño Figma «Publica»): búsqueda, banners, categorías por cocina y carruseles. Usa `GET /public/restaurants?include_unpublished=true`, que añade `published` y `occupancy` (% de mesas ocupadas). Todas las tarjetas llevan al perfil; «Próximamente» solo indica que el restaurante aún no publica su página digital.
- /{slug}: perfil del restaurante (diseño Figma «Regiomontacos - Landing»). La sección superior es del restaurante: su página digital publicada desde Gestión, completa, a todo lo ancho y con su alto real (el marco no ejecuta scripts; `sandbox="allow-same-origin"` solo permite medir su alto). Si aún no hay página, una portada con su color y logo. Lo demás es la misma plantilla para todos. Debajo: aforo en vivo, mapa de mesas 2D/3D, reserva y menú.
  - Aforo: `GET /public/restaurants/{slug}/floor` (estado público de cada mesa y el plano de Gestión › Mesas). Se consulta al cargar y cada 10 s; si ya se eligió horario, también se refresca su disponibilidad.
  - Mapa 2D/3D: es el mismo visor de Gestión › Mesas (vista superior y maqueta con sillas, sombras y etiquetas). El motor vive en `apps/gestion/src/features/floor` y Zomak-Go guarda una copia idéntica en `src/features/floor-scene`; tras cambiarlo en Gestión ejecuta `node scripts/sync-floor-scene.mjs` (`tests/floor-scene-sync.test.js` falla si difieren). En Zomak-Go recibe solo datos públicos: sin comensales, pedidos ni pictogramas de servicio. Colores: verde libre/disponible, azul tu mesa, ámbar ocupada, gris no disponible. «Ver mesas en lista» es la alternativa con teclado.
  - Reserva: elegir una mesa del mapa o «Consultar disponibilidad» llama a `/availability`, que decide qué mesas se ofrecen: para la próxima hora y media solo las libres según el aforo en vivo; para más tarde, las que no tienen reserva en ese horario.
- /cuenta: registro, acceso y reservas propias. La cuenta de cliente solo guarda nombre, correo y contraseña (hash Argon2) en la tabla `users` con rol `customer`. Acepta `?modo=registro` para abrir la pestaña de registro y `?volver=/ruta` para regresar tras entrar. El encabezado muestra «Iniciar sesión» o el avatar del cliente.
- Reserva con sesión: el formulario rellena nombre y correo de la cuenta (el correo queda fijo porque la API exige que coincida). Sin sesión, el propio formulario ofrece entrar o registrarse sin perder la mesa elegida.
- /business: redirige a Gestión, donde ahora vive la landing de negocios. «Zomak para negocios» del menú lleva directo a Gestión; el menú ya no muestra «Gestionar restaurante».
- `/reserva/{id}#token=…` permite consultar o cancelar una reserva mediante un enlace privado.
- /sitemap.xml y /robots.txt: indexación; cuenta y confirmaciones no se indexan.

Pública envía el token nuevo por encabezado al consultar y por cuerpo al cancelar. Los enlaces beta con `?token=…` siguen funcionando y la página traslada el token al fragmento al cargar. Mantén estos enlaces fuera de publicaciones, registros de analítica y capturas compartidas.

## Configuración y comprobaciones

Usa .env.example como referencia. NEXT*PUBLIC_BETA_API es pública; BETA_API_URL configura el acceso de servidor a la API. Ningún secreto debe usar el prefijo NEXT_PUBLIC*.

    npm run lint
    npm run typecheck
    npm run build
    npm start
