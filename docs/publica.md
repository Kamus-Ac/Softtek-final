# Proyecto web pública

**Raíz:** apps/publica. React, Next App Router y TypeScript estricto.

Desde esta carpeta:

    npm ci
    npm run dev

Abre http://127.0.0.1:5175. Requiere el backend Python en 3150. No necesita que gestión esté activa, salvo para administrar/publicar datos nuevos.

src/app compone rutas y metadatos. src/features agrupa discovery, restaurantes, autenticación, cuenta y reservas. Los controles reutilizables están en src/components, los modelos en src/types y los formatos/cliente HTTP en src/lib.

El directorio, las fichas, sus menús y el sitemap se generan en servidor desde la API, sin mocks ni dependencia del editor GrapesJS. Las reservas, la cuenta y la confirmación son componentes interactivos React.

## Rutas

- /: directorio Zomak-Go (diseño Figma «Publica»): búsqueda, banners, categorías por cocina y carruseles. Banners y secciones de tarjetas son una sola hilera horizontal: en móvil se deslizan con el dedo y en PC muestran flechas a los lados (`Rail.tsx`; también funcionan con trackpad o Shift + rueda). Usa `GET /public/restaurants?include_unpublished=true`, que añade `published` y `occupancy` (% de mesas ocupadas). Todas las tarjetas llevan al perfil; «Próximamente» solo indica que el restaurante aún no publica su página digital.
- /{slug}: perfil del restaurante (diseño Figma «Regiomontacos - Landing»). La sección superior es del restaurante: su página digital publicada desde Gestión, completa, a todo lo ancho y con su alto real (el marco no ejecuta scripts; `sandbox="allow-same-origin"` solo permite medir su alto). En PC ocupa todo el ancho de la ventana, sin márgenes. Dentro del marco, las unidades `vh` del CSS se convierten a píxeles del alto de la ventana (`utils/viewport-units.ts`), para que una portada de `100vh` mida una pantalla y no crezca con el marco. Si aún no hay página, una portada con su foto (`imageUrl`) o, sin foto, su color y logo. Lo demás es la misma plantilla para todos. Debajo: aforo en vivo, mapa de mesas 2D/3D, reserva y menú.
  - Aforo: `GET /public/restaurants/{slug}/floor` (estado público de cada mesa y el plano de Gestión › Mesas). Se consulta al cargar y cada 10 s; si ya se eligió horario, también se refresca su disponibilidad.
  - Mapa 2D/3D: es el mismo visor de Gestión › Mesas (vista superior y maqueta con sillas, sombras y etiquetas). El motor vive en `apps/gestion/src/features/floor` y Zomak-Go guarda una copia idéntica en `src/features/floor-scene`; tras cambiarlo en Gestión ejecuta `node scripts/sync-floor-scene.mjs` (`tests/floor-scene-sync.test.js` falla si difieren). En Zomak-Go recibe solo datos públicos: sin comensales, pedidos ni pictogramas de servicio. Colores: verde libre/disponible, azul tu mesa, ámbar ocupada, gris no disponible. «Ver mesas en lista» es la alternativa con teclado.
  - Reserva: elegir una mesa del mapa o «Consultar disponibilidad» llama a `/availability`, que decide qué mesas se ofrecen: para la próxima hora y media solo las libres según el aforo en vivo; para más tarde, las que no tienen reserva en ese horario.
- /cuenta: registro, acceso y reservas propias. La cuenta de cliente solo guarda nombre, correo y contraseña (hash Argon2) en la tabla `users` con rol `customer`. Acepta `?modo=registro` para abrir la pestaña de registro y `?volver=/ruta` para regresar tras entrar. El encabezado muestra «Iniciar sesión» o el avatar del cliente.
- Reserva con sesión: el formulario rellena nombre y correo de la cuenta (el correo queda fijo porque la API exige que coincida). Sin sesión, el propio formulario ofrece entrar o registrarse sin perder la mesa elegida.
- /business: redirige a Gestión, donde ahora vive la landing de negocios. «Zomak para negocios» del menú lleva directo a Gestión; el menú ya no muestra «Gestionar restaurante».
- `/reserva/{id}#token=…` permite consultar o cancelar una reserva mediante un enlace privado.
- /sitemap.xml y /robots.txt: indexación; cuenta y confirmaciones no se indexan.

Pública envía el token nuevo por encabezado al consultar y por cuerpo al cancelar. Los enlaces beta con `?token=…` siguen funcionando y la página traslada el token al fragmento al cargar. Mantén estos enlaces fuera de publicaciones, registros de analítica y capturas compartidas.

## Imágenes de los restaurantes

Cada restaurante puede tener una foto de portada (`imageUrl`). Se usa en su tarjeta del directorio, en su banner de «Novedades» y en la portada de su perfil cuando aún no publica página digital. Sin foto se sigue viendo como antes: el logo de la landing si el nombre coincide (Chilo, Regiomontacos, Shake Shack) o un color con la inicial. En el banner, la foto llena el banner y el color solo queda detrás del texto; el logo va en un círculo blanco a la derecha. En la tarjeta, el logo va sobre un fondo claro para que se lea completo.

Portadas fijas de la demo: si **Tacos Pipe** o **El Pollo Loco** no tienen foto propia, usan una foto de Unsplash (licencia libre, sin marcas) servida desde `images.unsplash.com` (`DEMO_PHOTOS` en `apps/publica/src/features/discovery/utils/visuals.ts`). En cuanto suban su foto desde Gestión, esa tiene prioridad.

La foto se guarda en la tabla `restaurant_images` (migración `0020_restaurant_image`; sin fila = sin foto). Acepta dos formas:

- Un enlace `https://…` a la imagen (por ejemplo, subida a Cloudinary, Imgur o el sitio del restaurante).
- Una ruta de la web pública, como `/restaurantes/mi-slug.webp`: copia el archivo a `apps/publica/public/restaurantes/` y haz deploy de Pública. Recomendado: `.webp` horizontal de unos 1200 × 650 px y menos de 300 KB.

Formas de ponerla:

1. **Gestión** › Configuración › Restaurante › «Foto de portada en Zomak-Go»: «Subir foto» (JPG, PNG o WebP desde el equipo; ver [Fotos subidas desde Gestión](#fotos-subidas-desde-gestión)) o pega la URL en el campo de abajo, y «Guardar configuración». Lo hace el dueño o gerente; el administrador de plataforma puede cambiar de restaurante y repetirlo.
2. **API**: `PATCH /api/restaurants/{id}` con `{"imageUrl": "https://…"}` (vacío `""` la quita).
3. **SQL** (Neon o PostgreSQL local), útil para cargar varias a la vez:

```sql
-- Ver qué restaurantes hay y cuáles ya tienen foto
SELECT r.slug, r.name, i.url
FROM restaurants r LEFT JOIN restaurant_images i ON i.restaurant_id = r.id
ORDER BY r.name;

-- Poner o cambiar la foto de uno (repite la línea por restaurante)
INSERT INTO restaurant_images (restaurant_id, url)
SELECT id, '/restaurantes/mi-slug.webp' FROM restaurants WHERE slug = 'mi-slug'
ON CONFLICT (restaurant_id) DO UPDATE SET url = EXCLUDED.url;
```

Antes de usarla en el hosting aplica la migración (`python -m restaurant_backend.cli migrate`; el contenedor de Railway lo hace solo si tiene `MIGRATION_DATABASE_URL`) y, con roles separados en Neon, `grant-app-role` para que la API pueda leer la tabla nueva.

## Fotos de los platillos

Cada platillo del menú puede tener una foto (`imageUrl`), con las mismas dos formas que las portadas: un enlace `https://…` o una ruta de la web pública como `/platillos/tacos-pastor.webp` (copia el archivo a `apps/publica/public/platillos/` y haz deploy de Pública; recomendado: `.webp` cuadrado de unos 600 × 600 px y menos de 150 KB).

Se ve en el menú del perfil de Zomak-Go (en lugar del ícono), en el widget «Menú dinámico» de la página digital (editor de Gestión y página publicada) y como miniatura en Gestión › Menú. Sin foto, todo se ve como antes: ícono de plato o bebida en Zomak-Go y solo texto en el widget.

La foto se guarda en la tabla `product_images` (migración `0021_product_image`; sin fila = sin foto). Formas de ponerla:

1. **Gestión** › Menú › «Editar» en el platillo › «Foto del platillo»: «Subir foto» o pega la URL, y «Guardar».
2. **API**: `POST` o `PATCH /api/restaurants/{id}/products/{productId}` con `"imageUrl": "https://…"` (vacío `""` la quita; si no se envía, se conserva).
3. **SQL**, útil para cargar varias a la vez:

```sql
-- Ver los platillos de un restaurante y cuáles ya tienen foto
SELECT p.id, p.name, i.url
FROM products p
JOIN restaurants r ON r.id = p.restaurant_id
LEFT JOIN product_images i ON i.product_id = p.id
WHERE r.slug = 'mi-slug' AND p.active
ORDER BY p.category, p.name;

-- Poner o cambiar la foto de un platillo por nombre (repite la línea por platillo)
INSERT INTO product_images (product_id, url)
SELECT p.id, '/platillos/tacos-pastor.webp'
FROM products p JOIN restaurants r ON r.id = p.restaurant_id
WHERE r.slug = 'mi-slug' AND p.name = 'Tacos al pastor'
ON CONFLICT (product_id) DO UPDATE SET url = EXCLUDED.url;

-- Quitar una foto
DELETE FROM product_images WHERE product_id = '<id del platillo>';
```

Igual que con las portadas, aplica la migración antes de usarla en el hosting y, con roles separados en Neon, ejecuta `grant-app-role` para que la API pueda leer y escribir la tabla nueva.

## Configuración y comprobaciones

Usa .env.example como referencia. NEXT*PUBLIC_BETA_API es pública; BETA_API_URL configura el acceso de servidor a la API. Ningún secreto debe usar el prefijo NEXT_PUBLIC*.

    npm run lint
    npm run typecheck
    npm run build
    npm start

## Fotos subidas desde Gestión

«Subir foto» (portada y platillos) no necesita Cloudinary ni deploy de Pública:

- Gestión reduce la foto a 1600 px por lado y la convierte a WebP en el navegador, y la envía a `POST /api/restaurants/{id}/images` (cuerpo crudo `image/jpeg`, `image/png` o `image/webp`, máx. 1.9 MB; solo dueño, gerente o administrador). La API revisa la firma del archivo, no solo el tipo.
- La API la guarda en `UPLOADS_DIRECTORY/<restaurante>/<aleatorio>.webp` y devuelve `{"url": "/media/<restaurante>/<archivo>"}`. Esa ruta se guarda en `restaurant_images` o `product_images` como cualquier otra: **no hay migración nueva**.
- `GET /media/<restaurante>/<archivo>` es público (las fotos se ven en Zomak-Go) y se cachea un año, porque el nombre nunca se reutiliza. La web pública reenvía `/media/*` a `BETA_API_URL`, así que la ruta funciona igual que `/platillos/…` en Zomak-Go, Gestión y la página digital.
- En local el directorio es `services/data/uploads/` (fuera de Git). En Railway el Dockerfile usa `/data/uploads`, dentro del volumen montado en `/data`: sin volumen las fotos se pierden en cada deploy. Cambiar o quitar una foto no borra el archivo anterior.
