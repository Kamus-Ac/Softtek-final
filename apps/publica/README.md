# Web pública de restaurantes

Aplicación pública del monorepo con 14 patrones de ruta. El directorio y las fichas consumen servicios de servidor con datos ficticios locales. La compilación de producción sirve para demostración técnica.

| Fase | Entrega |
| --- | --- |
| 0 | Inicialización, scripts y configuración. |
| 1.1 | Rutas, layouts y navegación. |
| 1.2 | Módulos por funcionalidad y estructura de Page Builder. |
| 1.3 | Modelos internos de dominio. |
| 1.4 | Datos ficticios, adaptadores de servicios y fichas de demostración. |
| 1.5 | Auditoría, aislamiento de resultados de servicios y pruebas reproducibles. |
| 1.6.1 | Prueba de concepto del editor visual con GrapesJS Core. |
| 1.6.2 | Biblioteca de 13 bloques, composiciones responsivas y widget experimental de menú. |
| 1.6.3.A | Proyecto editable y documento V1 normalizado con diagnóstico y recarga en memoria. |
| 1.6.3.B | Widgets experimentales para horarios, ubicación, contacto, disponibilidad y reservaciones. |
| 1.6.4 | Guardado manual y recuperación local de borradores versionados para Casa Oliva. |
| 1.6.5 | Vista previa del último borrador mediante un renderizador React independiente del editor. |
| 1.6.6 | Auditoría y cierre de la prueba de concepto. GrapesJS Core 0.23.9 adoptado como motor de edición de desarrollo. |
| 2.1 | Página principal con búsqueda por texto y ciudad, exploración por cocina y directorio filtrado. |
| 2.2 | Directorio con formulario propio, total filtrado y paginación de 12 restaurantes. |
| 2.3 | Filtros por varias cocinas, eliminación individual y orden por nombre. |
| 2.4 | Fichas públicas con datos operativos y una ficha personalizada de demostración servida desde un documento V1 validado. |
| 2.5 | Consulta interactiva de disponibilidad simulada y selección preliminar de horarios. |
| 2.6 | Reserva simulada de invitado con revisión, revalidación del horario y comprobante temporal. |
| 2.7 | Formularios de registro y acceso, sesión local de demostración y protección de rutas de cuenta. |
| 2.8 | Perfil con edición validada, historial ficticio autorizado y contacto precargado en reservas. |

## Instalación y ejecución

Usa Node.js 24 LTS y npm. La configuración se verificó con Node.js 24.19.0 y npm 11.17.0. El rango compatible se indica en `engines.node` de `package.json`.

| Tecnología | Versión instalada |
| --- | --- |
| Next.js con App Router / `eslint-config-next` | 16.4.6 |
| React / React DOM | 19.3.1 |
| TypeScript estricto | 5.9.3 |
| Tailwind CSS / `@tailwindcss/postcss` | 4.3.5 |
| PostCSS | 8.5.33 |
| ESLint | 9.39.5 |
| GrapesJS Core | 0.23.9 (BSD-3-Clause) |

ESLint 9 llegó al fin de soporte. La migración queda pendiente de verificar compatibilidad de `eslint-config-next` y sus plugins con ESLint 10. [Soporte de versiones de ESLint](https://eslint.org/version-support/)

Desde la raíz del repositorio:

```sh
cd apps/publica
npm ci
npm run dev
```

Abre http://localhost:3000. La página inicial funciona sin variables de entorno. Usa `.env.example` para documentar las variables que se incorporen y guarda tus valores locales en `.env.local`.

| Comando | Uso |
| --- | --- |
| `npm run dev` | Inicia el servidor de desarrollo. |
| `npm run build` | Genera la compilación de producción. |
| `npm run start` | Sirve la compilación de producción después de `npm run build`. |
| `npm run lint` | Ejecuta ESLint. |
| `npm run typecheck` | Genera los tipos de rutas y comprueba TypeScript sin emitir JavaScript. |

### Validación

Desde `apps/publica`, con Node.js 24:

```sh
npm run lint
npm run typecheck
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/mock-services.test.mjs tests/page-document.test.mjs tests/page-draft.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/page-renderer.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/page-builder-compatibility.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/restaurant-search.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/restaurant-directory.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/restaurant-advanced-search.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/restaurant-profile.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/availability.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/reservation.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/auth.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/account.test.mjs
npm run build
```

Las pruebas usan el ejecutor nativo de Node.js y comprueban integridad de datos, filtros, paginación, aislamiento de resultados y disponibilidad. Para una comprobación HTTP de producción ejecuta `npm run start -- --port 3100` si ese puerto está libre. Visita el directorio, las tres fichas, el alias, las rutas de reserva y las dos vistas del editor. Comprueba también el código HTTP, además del contenido, en `/restaurantes/no-existe` y en una URL inexistente fuera del catálogo.

### Página principal y búsqueda

`HomeScreen` compone la presentación, `RestaurantSearchForm`, los enlaces por cocina y hasta tres restaurantes en el orden del servicio. `RestaurantCard` se usa en la portada y el directorio con el mismo `RestaurantSummary`, que puede incluir descripción y portada local. Si falta una imagen local válida, se usa el recurso de demostración.

`RestaurantSearchForm` envía un GET a `/restaurantes` desde la portada y el directorio. Usa el componente `Form` de Next.js con una ruta como destino. Con JavaScript, las transiciones del enrutador restauran los controles desde la URL al recorrer el historial. El envío HTML nativo sigue disponible sin JavaScript.

| Parámetro | Criterio |
| --- | --- |
| `query` | Texto en el nombre o descripción. Se recortan los extremos y se reducen espacios consecutivos. |
| `city` | Ciudad, con coincidencia exacta según la normalización del servicio. |
| `cuisine` | Tipo de cocina. Puede repetirse para buscar cualquiera de los valores indicados. |
| `page` | Página desde 1, en dígitos decimales y dentro del rango de enteros seguros de JavaScript. |
| `sort` | `default` conserva el orden del servicio, `name-asc` ordena de A a Z y `name-desc` de Z a A. |

El directorio interpreta los criterios en el servidor y llama a `RestaurantService.listPage(filters)`. Los filtros de texto, ciudad y cocina se aplican juntos. Se omiten los campos singulares repetidos, los valores vacíos o malformados, los criterios de más de 160 caracteres normalizados y los parámetros fuera de alcance. Un criterio bien formado que no coincide con el catálogo muestra el estado sin resultados. El servicio conserva su comparación sin distinguir mayúsculas ni acentos. Los errores se propagan al estado de error de la ruta.

La portada usa `RestaurantService.list()` sin paginación. El adaptador local devuelve el catálogo completo para derivar ciudades y cocinas únicas antes de recortar la selección de tarjetas.

Para probar manualmente, envía **Casa Oliva** con Enter, busca **RAIZ NORTE**, elige **Monterrey**, abre la categoría **Japonesa** y prueba un texto sin coincidencias. Recarga los resultados, vuelve con el historial y abre una ficha desde su tarjeta.

`tests/browser/restaurant-search.mjs` comprueba navegación, foco, resultados y ausencia de GrapesJS en la portada y el directorio a 320, 375, 768 y 1440 px. Ejecuta el script con una instancia activa y Playwright disponible en el entorno. Si Node no encuentra el paquete desde la aplicación, usa `PLAYWRIGHT_MODULE` para indicar la ruta al paquete existente. La comprobación adicional sin JavaScript usa la compilación local, ya que el streaming del servidor de desarrollo puede dejar visible el estado de carga en ese modo.

```sh
node tests/browser/restaurant-search.mjs http://localhost:3000
node tests/browser/restaurant-search.mjs http://localhost:3100 --check-no-js
```

### Directorio paginado

`RestaurantDirectoryScreen` reúne el formulario compartido, los criterios activos, el resumen, la cuadrícula de `RestaurantCard` y `DirectoryPagination`. El formulario restaura los controles desde la URL y empieza una búsqueda en la página 1. Los enlaces de paginación mantienen los criterios y el orden.

El tamaño provisional es de **12 restaurantes por página**. Si `page` falta, está vacío o repetido, o queda fuera del rango de enteros positivos seguros, se usa la página 1. Se aceptan espacios en los extremos y ceros iniciales. Los enlaces generados omiten `page=1`. Si se pide una página válida que excede el total disponible, un enlace lleva a la última página vigente y conserva los criterios. Cuando el total es cero, el destino es la página 1. Con una sola página se omite la navegación paginada.

`RestaurantService.listPage({ ...filters, pagination: { page, pageSize } })` devuelve `{ items, page, pageSize, total }`. El mock aplica los filtros, ordena el conjunto filtrado, calcula el total y recorta la página. `list()` conserva el orden predeterminado para la portada y la generación de rutas de fichas. El directorio consulta por separado el catálogo completo del mock para obtener ciudades y cocinas, incluso cuando la búsqueda actual no devuelve resultados.

Para probar, abre `/restaurantes`, busca por texto y cambia de ciudad. Entra desde una cocina de la portada y comprueba que se conserva al enviar el formulario. Visita `/restaurantes?city=Monterrey&page=9` y usa el enlace a la página disponible. El catálogo habitual de tres restaurantes tiene una sola página. La prueba de navegador renderiza además el mismo directorio con **31 registros deterministas** en un contexto aislado de Playwright. Así comprueba tres páginas filtradas sin agregar registros al catálogo habitual.

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/browser/restaurant-directory.mjs http://localhost:3000
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/browser/restaurant-directory.mjs http://localhost:3100 --check-no-js
```

La verificación en Chrome con Playwright cubrió desarrollo y producción local a 320, 375, 768 y 1440 px. También comprobó la búsqueda GET sin JavaScript en producción local y la compatibilidad de la portada, las fichas, el editor y su vista previa. Las 49 pruebas existentes y las 7 nuevas pasaron con el ejecutor de Node.js.

### Búsqueda avanzada

El formulario GET del directorio permite combinar texto, ciudad y varias cocinas. Las cocinas se combinan mediante **OR** y los grupos de texto, ciudad y cocina mediante **AND**. Texto y filtros comparten la comparación existente sin distinguir mayúsculas ni acentos. El parámetro `cuisine` se repite por cada opción. Se ignoran los duplicados equivalentes y se conservan las primeras 24 cocinas distintas y válidas. Cada criterio de texto, ciudad o cocina admite hasta 160 caracteres normalizados. Las ciudades y cocinas desconocidas con formato válido permanecen visibles para poder quitarlas.

`ActiveFilters` muestra una acción individual por texto, ciudad y cocina. **Quitar filtros** borra esos criterios y conserva el orden. Para recuperar el orden original, elige **Orden predeterminado**. Cambiar criterios u orden vuelve a la página 1. Al paginar se conservan los criterios y `sort`. Un `sort` ausente, inválido o repetido usa el predeterminado. Los enlaces generados omiten `sort=default` y `page=1`. El orden por nombre usa comparación en español y desempata por identificador ascendente en ambas direcciones.

Para comprobar el flujo, abre `/restaurantes`, selecciona Monterrey, Japonesa y Mexicana, y prueba ambos órdenes por nombre. Quita una cocina y luego pulsa **Quitar filtros**. Recarga la URL para comprobar que los controles y resultados conservan los criterios aplicados.

La regresión de esta fase conserva las 56 pruebas anteriores y añade seis para normalización, orden en español y empates, ordenamiento antes de paginar y navegación de criterios. Las pruebas de Chrome usan los comandos del directorio paginado y recorren tres páginas con el catálogo aislado de 31 registros.

Con backend quedan por acordar la búsqueda por texto, ciudad y cocinas, las reglas AND y OR, la normalización y sus límites, los órdenes permitidos y el desempate, la paginación posterior al ordenamiento, el total filtrado y una fuente completa de opciones. Son propuestas internas. Para la Fase 2.4 conviene conservar las URL reproducibles y validar el contrato con catálogos más amplios antes de añadir otros criterios. Los filtros de disponibilidad quedan pendientes de su modelo y servicio.

### Editor visual experimental

Abre [/editor/demo-restaurant](http://localhost:3000/editor/demo-restaurant) con el servidor de desarrollo activo. **Bloques** reúne 18 elementos. En **Restaurante** encontrarás la portada, el menú dinámico, los horarios comerciales, la ubicación, el contacto, la disponibilidad y las reservaciones. **Ajustes** edita las opciones de presentación y **Estilos** controla el aspecto por dispositivo. Los datos de Casa Oliva provienen de los servicios de demostración.

Pulsa **Guardar borrador** cuando termines de editar. El workspace muestra la revisión y la fecha del último guardado. Al volver a abrir el editor con el mismo perfil y origen, se verifica y restaura el último borrador. Si aparece un error de recuperación, **Abrir diseño inicial** permite seguir editando. El borrador previo se conserva hasta que confirmes su eliminación.

Después de guardar, abre **Abrir vista previa** para ver la revisión local en React con los seis widgets. Puedes comparar el ancho disponible, el de tableta y el de móvil. El enlace **Volver al editor** recupera el borrador para continuar trabajando. Si intentas abrir la vista previa con cambios pendientes, el editor pide confirmación antes de salir.

En **Diagnóstico del documento**, **Validar documento** muestra el JSON V1 derivado y **Recargar en memoria** reconstruye los widgets a partir del contexto público. La disponibilidad muestra dos consultas fijas. El botón de reservaciones del lienzo está deshabilitado y el enlace de la vista previa conduce a la reserva demostrativa. Consulta la [arquitectura y los pasos de prueba](src/features/page-builder/README.md#vista-previa-local).

El cierre de la Fase 1.6 mantiene el editor en GrapesJS 0.23.9 y la presentación en React. Los fixtures del editor congelan la forma del borrador y su salida V1. Para publicar quedan pendientes autorización, validación y almacenamiento transaccional en servidor. Consulta el [ADR de adopción](docs/adr/001-adopcion-grapesjs.md) y los [comandos de regresión y medición](src/features/page-builder/README.md#auditoría-y-compatibilidad).

## Arquitectura modular

```text
src/
├── app/
│   ├── (public)/
│   ├── (restaurant)/
│   ├── (auth)/
│   ├── (account)/
│   ├── (booking)/
│   └── (editor)/
├── components/
│   ├── layout/
│   ├── ui/
│   ├── shared/
│   └── feedback/
├── features/
│   ├── home/components/
│   ├── discovery/       # components/, services/, types/ y utils/
│   ├── restaurants/     # components/, services/ y types/
│   ├── availability/    # services/ y types/
│   ├── reservations/    # components/ y types/
│   ├── auth/components/
│   ├── account/         # components/ y types/
│   └── page-builder/
│       ├── blocks/
│       ├── editor/
│       ├── preview/
│       ├── renderer/
│       ├── registry/
│       ├── schemas/
│       ├── theme/
│       ├── hooks/
│       ├── services/
│       ├── types/
│       └── utils/
├── config/
├── hooks/
├── lib/
├── mocks/
├── styles/
└── types/
```

| Ruta | Contenido |
| --- | --- |
| `src/app/` | Rutas, layouts, metadatos, parámetros y composición de pantallas. Incluye las páginas informativas y los estados que App Router resuelve por convención. |
| `src/components/` | Layouts de navegación y componentes reutilizables. `ui/` se reserva para elementos base, `shared/` para composiciones reutilizadas y `feedback/` para estados compartidos. |
| `src/features/` | Pantallas, lógica e integraciones específicas de cada funcionalidad. |
| `src/lib/` | Infraestructura y utilidades generales que pueden usar varias funcionalidades. |
| `src/hooks/` | Hooks reutilizables de React. |
| `src/types/` | Tipos compartidos de la aplicación. |
| `src/config/` | Configuración transversal, incluidas las rutas estáticas y los generadores de rutas dinámicas. |
| `src/styles/` | Hoja global y entrada de Tailwind CSS. |
| `src/mocks/` | Restaurantes, menús, horarios y escenarios de disponibilidad ficticios para desarrollo y pruebas. |
| `public/images/`, `public/icons/`, `public/fonts/` | Recursos estáticos. |

### Responsabilidades por funcionalidad

| Módulo | Responsabilidad en la aplicación |
| --- | --- |
| `home` | Pantalla inicial y entrada al directorio. |
| `discovery` | Directorio, filtros de búsqueda y lectura y construcción de parámetros. |
| `restaurants` | Fichas públicas y acceso a restaurantes y menús mediante un servicio. |
| `availability` | Formulario, validación, consulta simulada y selección de horarios por restaurante, fecha y número de personas. |
| `reservations` | Contacto de invitado, revisión, solicitud simulada y comprobante de confirmación. |
| `auth` | Acceso y registro de clientes. Incluye las pantallas temporales de inicio de sesión y registro. |
| `account` | Perfil, edición validada e historial de reservaciones de demostración. |
| `page-builder` | Editor visual experimental, borradores locales y renderizador React para la vista previa. |

### Convenciones de código y dependencias

- `app/` resuelve los parámetros de Next.js y compone las pantallas de `features/`. Las pantallas reciben los valores como props y usan Server Components por defecto.
- Coloca los componentes de un dominio en su módulo. Extrae a `components/` los elementos con reutilización real entre pantallas. Los componentes compartidos pueden importar configuración e infraestructura general y deben quedar libres de dependencias de `features/`.
- Coloca un adaptador de un dominio en `features/<módulo>/services/` cuando exista una integración concreta. Reserva `lib/` para infraestructura y utilidades transversales y `config/` para configuración compartida.
- Importa los archivos concretos y usa `@/*` para resolver desde `src/*` cuando facilite la lectura. Evita las dependencias circulares y los `index.ts` globales que reexportan módulos completos.
- Mantén el renderizador público libre de dependencias del editor. Casa Oliva usa el renderizador mediante la ficha personalizada de demostración. [Límites del constructor](src/features/page-builder/README.md)

Los directorios reservados contienen `.gitkeep` para que Git los incluya antes de incorporar su primera implementación. Las pantallas actuales son demostrativas. La consulta de disponibilidad real, las reservas, la autenticación y la persistencia en servidor siguen pendientes.

## Modelos de dominio

| Ubicación | Responsabilidad |
| --- | --- |
| `features/restaurants/types/` | Resumen para el directorio, ficha, ubicación, contacto público, cocinas, imágenes, horarios comerciales y menú. |
| `features/discovery/types/` | Filtros de búsqueda y paginación opcional. |
| `features/availability/types/` | Consulta por restaurante, fecha y número de personas, horarios reservables y resultado. |
| `features/reservations/types/` | Solicitud, contacto de reserva y registro con su estado para invitados o clientes registrados. |
| `features/account/types/` | Identidad y datos de contacto básicos del perfil del cliente. |
| `src/types/date-time.ts` | Convenciones de instante y zona horaria compartidas entre funcionalidades. |

Los modelos son internos y provisionales. Los DTO se definirán a partir del contrato oficial cuando backend lo publique. Los adaptadores de cada funcionalidad realizarán la validación y conversión en la frontera con la API. Esta fase describe tipos estáticos.

### Convenciones de tipado

- **Identificadores**. Se usan cadenas opacas cuya estructura interna no se interpreta. El `slug` es un valor de navegación separado del identificador del restaurante.
- **Fechas y horas**. La fecha de consulta es `YYYY-MM-DD` en la zona del restaurante. El horario comercial usa horas locales `HH:mm` de 24 horas. Cada día identifica si está cerrado o contiene uno o más intervalos. `closesNextDay` permite representar cierres después de medianoche. Los horarios reservables y las reservas usan instantes serializables RFC 3339 con desplazamiento UTC explícito o `Z`. [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339.html#section-5.6)
- **Zona horaria**. La ficha y el resultado de disponibilidad indican un identificador IANA, como `America/Mexico_City`. La ficha aporta el contexto del horario comercial y el resultado de disponibilidad conserva la zona incluso para una lista vacía. [Base de zonas horarias IANA](https://www.iana.org/time-zones)
- **Importes**. El precio del menú usa un entero seguro no negativo en unidades monetarias menores y un código alfabético ISO 4217. La escala depende de la moneda. Por ejemplo, `12500` con `MXN` representa 125 pesos. [ISO 4217](https://www.iso.org/iso-4217-currency-codes.html)
- **Opcionales**. Se omiten los campos que no apliquen o cuyo valor aún no esté disponible. Una lista presente y vacía expresa ausencia de elementos. Por ejemplo, `slots: []` indica que la consulta no devuelve horarios. La paginación provisional usa páginas numeradas desde 1.

### Datos operativos y personalización

Los horarios comerciales describen la apertura habitual. La disponibilidad de reservas corresponde a una fecha y un tamaño de grupo y siempre se confirma con backend. Una solicitud contiene el horario elegido y el contacto necesario. Una reserva confirmada exige una referencia. Los estados de reserva provisionales son `pending`, `confirmed` y `cancelled`. La identidad de una cuenta autenticada deberá provenir de backend.

El tema, la composición y el contenido editorial pertenecen a la personalización. Los precios, la disponibilidad de productos y horarios reservables y las reglas de reservas pertenecen a la operación. Los bloques correspondientes deberán consultar datos autorizados del restaurante. Consulta el [modelo experimental de PageDocument](src/features/page-builder/README.md#proyecto-editable-y-documento-v1).

### Decisiones pendientes con backend

- Acordar formato de identificadores y slugs, catálogo de cocinas, campos públicos de ubicación y contacto, y modalidad de paginación.
- Acordar publicación de horarios comerciales, formato de fechas y zonas, y cómo se identifica un horario reservable al solicitar una reserva.
- Confirmar monedas, unidades menores, estado público de productos y orden del menú.
- Acordar estados y transiciones de reserva, emisión de referencias, datos mínimos de contacto e identidad de invitados y clientes registrados.

## Servicios y origen de datos

| Interfaz | Operaciones asíncronas |
| --- | --- |
| `RestaurantService` | `list(filters?)`, `listPage(filters)`, `getBySlug(slug)` y `getMenu(restaurantId)`. |
| `AvailabilityService` | `getAvailability({ restaurantId, date, partySize })`. |
| `PublishedPageService` | `getByRestaurantId(restaurantId)` para obtener la revisión publicada. |
| `ReservationService` | `create(request)` para solicitar una reserva de demostración. |
| `ReservationHistoryService` | `listForCustomer(customerId)` para consultar el historial del cliente verificado. |

`src/lib/data-services.ts` selecciona los adaptadores del servidor. Los de restaurantes, publicaciones, disponibilidad e historial usan las fuentes locales de `src/mocks/`. El de creación de reservas compone los servicios de restaurantes y disponibilidad. Cada adaptador futuro deberá traducir los DTO del backend a modelos de dominio.

El layout obtiene los slugs de `RestaurantService.list()` mediante `generateStaticParams` y añade el alias de `config/routes.ts`. La ficha pública usa esa lista para prerenderizar y necesita un nuevo build para incorporar otros slugs. La ruta de reserva se renderiza por solicitud porque lee los parámetros de consulta y necesita la hora actual. Resuelve el slug antes de mostrar la carga de disponibilidad para conservar el HTTP 404. Los indicadores de carga general se aplican a los grupos público y editor. [Generación de parámetros estáticos](https://nextjs.org/docs/app/api-reference/functions/generate-static-params) · [Streaming y códigos HTTP](https://nextjs.org/docs/app/api-reference/file-conventions/loading)

La búsqueda de restaurantes compara el texto con el nombre y la descripción. Los filtros admiten coincidencia exacta por ciudad y cualquiera de las cocinas seleccionadas. Las comparaciones ignoran mayúsculas y acentos. La paginación empieza en 1, conserva el orden del conjunto de demostración y se aplica después de filtrar. La consulta por fecha y `partySize` está disponible en cada ficha de reserva. Incorporarla al directorio requiere aplicar el criterio antes de paginar o delegarlo a backend.

Un listado sin coincidencias devuelve `[]`. Un restaurante desconocido devuelve `null` y la ficha pública lo transforma en un 404. Una consulta de disponibilidad válida sin horarios devuelve un resultado con `slots: []`. Las fechas o tamaños de grupo inválidos y la paginación inválida se rechazan con `RangeError`. Son convenciones internas de los adaptadores actuales.

Consulta los restaurantes, los casos de disponibilidad y los pasos de verificación en el [README de datos de demostración](src/mocks/README.md).

## Fichas públicas de restaurantes

En `/restaurantes/[slug]`, el servidor resuelve el slug con `RestaurantService` y consulta `PublishedPageService` con el identificador del restaurante que devolvió ese servicio. La interfaz de publicación es una propuesta interna. Devuelve `null` cuando no hay publicación o un registro con `revision` y `document` (`PageDocumentV1`, que ya contiene las identidades del documento y su propietario).

La ficha estándar de Raíz Norte y Kumo muestra la información pública del catálogo. Incluye cocina, descripción, portada y galería cuando existen, dirección, menú ordenado con precios en su moneda y estado de cada platillo, horarios por día y contacto como texto. Los días cerrados y los intervalos que terminan al día siguiente se identifican explícitamente. Si faltan horarios o platillos, la ficha lo indica. Ambos tipos de ficha enlazan a la reserva demostrativa con el slug canónico.

Casa Oliva usa un documento local adaptado de los fixtures `basico` y `widgets` del constructor y mantenido en `src/mocks/published-pages.ts`. Es una publicación ficticia. `PageRenderer` muestra el V1 en servidor y recibe un contexto operativo proyectado desde el restaurante ya resuelto. Lee el menú de la ficha cuando existe y sólo consulta el servicio de menú cuando falta. El layout mantiene la navegación de la plataforma fuera de los estilos del documento. [Integración con el constructor](src/features/page-builder/README.md#ficha-pública-personalizada)

Si la publicación es incompatible o pertenece a otro restaurante, se registra el fallo de validación en el servidor y se muestra la ficha estándar del restaurante solicitado. La ausencia de publicación es un caso normal. Los errores del servicio se propagan al manejo de errores de Next.js. Un slug desconocido conserva HTTP 404. El proyecto editable y los borradores guardados en el navegador quedan en el flujo del editor y su vista previa.

### Metadatos y SEO

El título y la descripción proceden de la ficha operativa. El alias `restaurante-demo` sigue mostrando Casa Oliva y lleva `noindex, follow`. Cuando se apruebe el origen público, configura `PUBLIC_SITE_ORIGIN` durante el build con un origen HTTP(S) sin ruta, credenciales, parámetros ni fragmento. Next.js emitirá el canónico del slug real, también para el alias, y usará la portada autorizada para Open Graph cuando exista. Sin ese origen se emiten título y descripción, y se omiten el canónico absoluto y las imágenes sociales.

### Verificación local

En `apps/publica`, ejecuta `npm run lint`, `npm run typecheck` y `npm run build`. La regresión usa el ejecutor de Node y el renderizador React del servidor.

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/mock-services.test.mjs tests/page-document.test.mjs tests/page-draft.test.mjs tests/page-renderer.test.mjs tests/page-builder-compatibility.test.mjs tests/restaurant-search.test.mjs tests/restaurant-directory.test.mjs tests/restaurant-advanced-search.test.mjs tests/restaurant-profile.test.mjs
```

Con Chrome y Playwright disponibles, ejecuta `node tests/browser/restaurant-profile.mjs http://localhost:3000` contra desarrollo y repite con el puerto de `npm run start -- --port 3100` tras compilar. `PLAYWRIGHT_MODULE` admite la ruta a una instalación existente. La prueba abre fichas desde la portada y el directorio, comprueba respuestas directas, foco y anchos de 320, 375, 768 y 1440 px, inspecciona recursos públicos y verifica la independencia del borrador en perfiles aislados.

La validación de esta fase incluyó 70 pruebas de Node y el recorrido en Chrome 158 con Playwright en desarrollo y producción local.

Para recorrerlo manualmente, abre Casa Oliva, Raíz Norte y Kumo desde la portada. Revisa el menú, horarios, ubicación y contacto de cada ficha. Usa la acción de reserva y regresa con **Volver al directorio**. Abre también `/restaurantes/restaurante-demo` y `/restaurantes/no-existe`. En un perfil de prueba, edita el título en `/editor/demo-restaurant`, guarda y comprueba la revisión en la vista previa. Recarga `/restaurantes/casa-oliva` y verifica que conserva su contenido público.

## Consulta de disponibilidad

Desde las tres fichas, la acción de reserva conduce a `/restaurantes/[slug]/reservar`. El formulario GET envía `date` y `partySize` al slug canónico. El servidor obtiene la identidad y la zona horaria desde `RestaurantService`. El alias `restaurante-demo` muestra el formulario de Casa Oliva. Se ignoran parámetros ajenos, incluido cualquier identificador de restaurante suministrado en la URL.

La pantalla inicia sin consultar, con la fecha del restaurante y dos personas. Usa su zona IANA para calcular el día inicial y mínimo en cada solicitud. `date` debe representar hoy o un día futuro válido en formato `YYYY-MM-DD`. `partySize` debe ser un entero decimal positivo y seguro. Una consulta incompleta, repetida o malformada muestra el error del campo y permite corregirlo. Se conservan los criterios válidos en la URL al recargar o recorrer el historial. Los límites de interfaz corresponden al formato de fecha y al rango de enteros seguros de JavaScript. Los límites comerciales quedan pendientes.

`AvailabilitySearchForm` sirve el formulario. `AvailabilityResults` consulta el `AvailabilityService` existente en servidor y verifica identidad, criterios, zona e instantes. Distingue carga, resultados, lista vacía, respuesta incompatible y fallo de servicio. Una zona inválida o ausente bloquea la consulta y muestra un aviso. Los instantes se presentan en español, por orden cronológico y en la zona del restaurante. Se excluyen los que ya empezaron. Como criterio provisional, el resultado puede incluir horas del día consultado o del siguiente. Estas últimas llevan el rótulo **día siguiente**. Las horas repetidas se distinguen por el desplazamiento horario cuando corresponde.

`AvailabilitySlotPicker` presenta un grupo de selección única y el resumen preliminar. Cambiar los criterios limpia la selección. El horario se identifica por su ID si existe o por el instante original. `AvailabilitySelection` reúne el ID del restaurante resuelto, la fecha consultada, el número de personas, la zona IANA y el horario original con su instante y su ID opcional. La Fase 2.6 usa este modelo en la solicitud de demostración. La consulta GET funciona sin JavaScript en producción local. La selección interactiva y los pasos posteriores requieren JavaScript.

El adaptador reutiliza los escenarios semanales por restaurante y los límites ficticios por horario. Los horarios comerciales siguen describiendo la apertura habitual. Los widgets del editor conservan sus ejemplos fijos y la integración interactiva del widget queda para una fase posterior. [Escenarios de disponibilidad](src/mocks/README.md#verificación-manual)

### Prueba manual y regresión

Abre Casa Oliva y selecciona un jueves futuro con dos personas para ver tres horarios. Selecciona uno y revisa el resumen. Cambia a seis personas para obtener un horario. Consulta un lunes o elige siete personas para ver el estado vacío. Recarga y usa Atrás y Adelante para revisar los criterios. Abre también la reserva de Raíz Norte, Kumo, `restaurante-demo` y un slug inexistente.

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/availability.test.mjs
node tests/browser/availability.mjs http://localhost:3000
node tests/browser/availability.mjs http://localhost:3100 --no-js
```

Ejecuta el último comando sobre una compilación local iniciada con `npm run start -- --port 3100`. Los casos de Node usan un reloj fijo. La prueba en Chrome usa perfiles aislados y cubre teclado, selección, historial, consulta GET, anchos de 320, 375, 768 y 1440 px, y recursos descargados.

La validación de esta fase incluyó las 70 pruebas anteriores, 11 nuevas de disponibilidad y los recorridos en Chrome 158 en desarrollo y producción local.

## Reserva simulada de invitado

La ruta de reserva presenta los pasos **Horario**, **Contacto** y **Revisión**. El usuario elige un horario, escribe contacto ficticio y revisa el resumen antes de enviarlo. Puede corregir el contacto o volver al selector. El nombre y el correo son obligatorios y el teléfono es opcional. Se recortan los espacios exteriores. El máximo es de 120 caracteres para el nombre, 254 para el correo y 32 para el teléfono. El correo admite hasta 64 caracteres antes de la arroba y requiere un dominio con etiquetas válidas separadas por puntos. El teléfono admite de 7 a 15 dígitos con separadores habituales. El formulario explica el uso de los datos ficticios y pide consentimiento para procesarlos en la demostración.

`ReservationJourney` conserva el borrador de contacto en memoria mientras esté montada la misma consulta. Cambiar de restaurante, fecha o grupo reinicia el recorrido. Ante un horario agotado se puede volver al selector, actualizar los horarios y conservar el contacto mientras se mantengan los mismos criterios. `ReservationContactForm` y `ReservationReview` gestionan la edición y revisión. Ambos usan la misma proyección de horario que la pantalla de confirmación.

`ReservationRequest` reúne el slug resuelto por la ruta, `AvailabilitySelection` y `ReservationContact`. La acción de servidor recibe la solicitud por POST, valida los campos de nuevo y llama a `ReservationService.create`. El adaptador simulado resuelve el restaurante, compara su ID y zona, comprueba la fecha y consulta `AvailabilityService` con la fecha y el grupo elegidos. Exige que coincidan el ID opcional del horario y su instante RFC 3339 original, y vuelve a comprobar que el instante siga en el futuro. Devuelve un resultado tipado de confirmación, horario no disponible, datos inválidos o fallo de servicio. Si confirma, genera un UUID y una referencia `DEMO-…` para una reserva de invitado.

Al enviar, el formulario anuncia el procesamiento, deshabilita los controles y bloquea envíos repetidos en la misma interfaz. Una nueva solicitud independiente puede generar otra referencia. La revalidación simulada carece de asignación de capacidad, idempotencia de backend y garantías transaccionales.

Sólo una respuesta exitosa emite un comprobante firmado en una cookie `HttpOnly` con duración de **10 minutos** y ámbito de `/reservas/confirmacion`. El comprobante contiene la referencia, el estado y los datos públicos del horario y restaurante. La clave de firma vive en el proceso local. La página valida firma, estructura y caducidad en servidor. Recargar dentro de ese plazo muestra el último comprobante de ese navegador mientras siga activo el proceso que lo firmó. Un navegador sin resultado o con un comprobante incompatible muestra un mensaje y acceso al directorio. El contacto se usa sólo durante la edición, revisión y solicitud. Se excluye de la URL, la cookie y el almacenamiento web.

Para probarlo abre Casa Oliva, consulta un jueves futuro con dos personas y elige un horario. Continúa al contacto con datos ficticios como `invitado@example.test`. Revisa, corrige el contacto y solicita la reserva. Recarga la confirmación para comprobar la referencia y abre la misma ruta en un perfil limpio para comprobar el estado sin resultado.

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs
node tests/browser/reservation.mjs http://localhost:3000
node tests/browser/reservation.mjs http://localhost:3100
```

El recorrido de navegador comprueba las tres fichas, el alias, teclado, estados de procesamiento, bloqueo de un segundo envío, horario ausente, recarga, manipulación del comprobante, privacidad y los anchos de 320, 375, 768 y 1440 px. El caso de horario ausente envía un instante que el adaptador no ofrece en esa consulta. Las pruebas de Node también modelan la desaparición del mismo horario entre consultas.

La validación de la Fase 2.6 incluyó las 81 pruebas anteriores y 11 de reservas, el recorrido de Chrome en desarrollo y producción local y las regresiones de búsqueda, directorio, fichas, disponibilidad, editor y vista previa.

## Acceso y cuenta de cliente

`/login` y `/registro` tienen formularios con validación en acciones de servidor por POST. El acceso solicita correo y contraseña. El registro también solicita nombre completo y confirmación de contraseña. La confirmación sólo se usa para validar consistencia. El teléfono podrá incorporarse posteriormente al perfil. El registro válido informa si el servicio está sin configurar o si el registro aún está pendiente. Las credenciales incorrectas reciben un mensaje común. El estado accesible informa cuando la solicitud se está procesando.

El nombre y el correo reutilizan validadores de contacto del flujo de invitado. Se recortan los espacios exteriores en estos dos campos. La política provisional de registro admite de 12 a 128 caracteres de contraseña. El acceso admite una contraseña no vacía de hasta 128 caracteres. La contraseña se procesa tal como se recibe. La identidad ficticia se compara con su correo sin distinguir mayúsculas. Las operaciones comprueban tipos, campos duplicados y valores ausentes.

`AuthService` declara `login`, `register` y `getSession` con resultados discriminados. `LoginInput` y `RegisterInput` contienen las credenciales sólo para la operación. `AuthSession` contiene una identidad `CustomerProfile`, su expiración y el tipo de sesión demostrativa. El límite de servidor `requireCustomerSession` protege cada página de cuenta antes de mostrar su contenido. Los destinos de regreso admitidos son `/perfil` y `/mis-reservas`. Los demás llevan a `/perfil` tras iniciar sesión.

### Demostración local

El modo normal usa el adaptador sin configurar. La demostración sólo se activa con el lanzador de desarrollo de esta aplicación, dos variables del proceso y una escucha en `127.0.0.1`. El adaptador valida el host de loopback y permanece desactivado en la compilación de producción. El lanzador usa `.next-demo-auth` para aislar su compilación del servidor de desarrollo habitual.

En PowerShell, ejecuta desde `apps/publica` con una contraseña **exclusivamente ficticia**. La huella usa SHA-256 sobre UTF-16LE para comparar la credencial de la prueba local.

```powershell
$passwordForLocalDemo = Read-Host "Contraseña ficticia" -MaskInput
$env:PUBLICA_DEMO_AUTH = "1"
$env:PUBLICA_DEMO_AUTH_PASSWORD_SHA256 = [Convert]::ToHexString(
  [Security.Cryptography.SHA256]::HashData([Text.Encoding]::Unicode.GetBytes($passwordForLocalDemo))
)
Remove-Variable passwordForLocalDemo
node scripts/dev-demo-auth.mjs 3101
```

Abre `http://127.0.0.1:3101/mis-reservas` en un perfil de prueba. Usa `cliente-demo@example.test` y la contraseña ficticia que elegiste. Comprueba el regreso a mis reservas, el perfil, la navegación pública y el cierre de sesión. Para deshabilitar la demostración, detén ese lanzador y quita ambas variables del proceso o cierra esa terminal. El desarrollo normal y `npm run start` mantienen el acceso deshabilitado.

La cookie `publica-demo-auth` es `HttpOnly`, `Secure` y `SameSite=Lax`. Contiene un token firmado sin datos de contacto. El servidor valida integridad y caducidad, y reconstruye sólo la identidad predefinida. La clave aleatoria permanece en memoria durante la vida del proceso y la sesión dura **15 minutos**. El cierre mediante POST expira sólo esta cookie. La revocación global se definirá con backend. El comprobante de reserva de invitado usa otra cookie y otra clave, y continúa disponible según sus propios 10 minutos. Reservar sigue admitiendo invitados.

La cabecera pública lee la sesión sólo cuando la demostración local está configurada. El build regular conserva el prerenderizado de portada y fichas. La reserva y el directorio mantienen sus rutas dinámicas existentes. El editor y la publicación requieren sus propios permisos de backend. La sesión local de cliente sirve para probar la navegación y las rutas de cuenta.

### Pruebas y continuación

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs
node tests/browser/auth.mjs http://localhost:3000
node tests/browser/auth.mjs http://127.0.0.1:3100
node tests/browser/auth.mjs http://127.0.0.1:3101 --demo
```

El puerto 3100 corresponde a una compilación local iniciada con `npm run start`. El recorrido `--demo` espera que el lanzador aislado esté configurado con la huella de `Clave-ficticia-Local27!`, la credencial ficticia de la prueba. Las pruebas de Node usan relojes fijos para verificar expiración y cookies manipuladas. Chrome verifica los formularios, las guardas, el cierre, el comprobante de invitado, el teclado y la responsividad en 320, 375, 768 y 1440 px.

La validación de la Fase 2.7 incluyó las 92 pruebas anteriores y 9 nuevas de autenticación. Se comprobó el modo deshabilitado en desarrollo y en una compilación local iniciada con las variables de demostración. La sesión sólo se verificó en el proceso aislado de desarrollo.

Antes de integrar FastAPI, acuerda registro, inicio y cierre, identidad verificada, política y hash seguro de contraseñas, limitación de intentos, verificación de correo, recuperación, cookies o tokens, expiración y revocación. También quedan por acordar la autorización de recursos, los permisos de propietarios y empleados y la retención y eliminación de datos.

## Perfil e historial

`/perfil` lee `CustomerProfile` de la sesión comprobada por `AuthService`. La proyección `readCustomerProfile` evita una consulta de perfil duplicada y distingue sesión inválida o vencida, error y perfil incompatible. La acción de actualización verifica nuevamente la sesión. Acepta nombre obligatorio de hasta 120 caracteres y teléfono opcional de hasta 32 caracteres con 7 a 15 dígitos y separadores admitidos. El correo se muestra sólo para lectura. Se rechazan campos repetidos, archivos y envíos con ID o correo manipulados. Cancelar descarta la edición y una solicitud válida devuelve **actualización no disponible**. El perfil ficticio permanece igual.

`/mis-reservas` obtiene el ID exclusivamente de la sesión de servidor. `ReservationHistoryService.listForCustomer` entrega únicamente las entradas del propietario. La proyección vuelve a comprobar la propiedad de cada entrada y rechaza el resultado si contiene una identidad incompatible. Las tarjetas muestran fecha y hora locales, personas, estado y referencia cuando está disponible. Enlazan a la ficha sólo si el catálogo confirma el mismo restaurante. Si una ficha se retira, se pueden conservar el nombre y la zona histórica cuando el registro los aporta. Los errores de consulta se muestran aparte de las listas vacías.

La categoría predeterminada es **Próximas**. `?tab=historial` y `?tab=todas` conservan la selección entre recargas. Las pendientes y confirmadas con instante futuro aparecen en próximas por orden ascendente. El historial reúne las canceladas y las reservas cuyo instante ya llegó, por orden descendente. Una pendiente pasada conserva su estado pendiente. **Todas** muestra próximas seguidas del historial. La clasificación compara instantes RFC 3339 y la presentación usa la zona IANA del restaurante.

El historial usa cuatro fixtures de sólo lectura de la identidad ficticia. Incluye dos reservas futuras en junio de 2036, una confirmada anterior y una cancelada. El comprobante de invitado mantiene su cookie y vigencia propias. El cierre de sesión invalida el acceso a las rutas de cuenta y conserva ese comprobante. Las páginas de cuenta se verifican por solicitud en modo demostrativo y excluyen la precarga de enlaces privados.

En la reserva, una sesión válida permite precargar nombre, correo y teléfono si existe. El usuario puede corregir esos campos para esa solicitud. El formulario envía la solicitud con el contrato de invitado de la Fase 2.6. Las nuevas reservas simuladas y las correcciones de contacto quedan fuera del perfil y del historial. La futura creación autenticada deberá asociar la reserva a la identidad verificada por el servidor.

### Verificación local de la cuenta

Usa el [lanzador local](#demostración-local) y entra a `/perfil` con la cuenta ficticia. Abre el editor de perfil, prueba un teléfono inválido y solicita un cambio válido para revisar el estado no disponible. En `/mis-reservas`, visita **Próximas**, **Historial** y **Todas**, y abre una ficha desde una tarjeta. Selecciona un horario de reserva y comprueba el contacto precargado. Cierra sesión y vuelve a abrir las dos rutas de cuenta.

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/browser/account.mjs http://127.0.0.1:3101 --demo
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/browser/account.mjs http://127.0.0.1:3100
```

El recorrido prueba el modo local aislado y el modo habitual con acceso deshabilitado. Los estados vacíos se prueban con un render aislado y datos inyectados. Las pruebas de Node usan reloj fijo y prueban historial, propiedad, estados, edición y precarga.

La validación de la fase incluyó 112 pruebas de Node y recorridos de Chrome a 320, 375, 768 y 1440 px. Se comprobaron la edición, las categorías, el aislamiento del comprobante de invitado y el regreso con el historial del navegador después del cierre de sesión.

Para integrar backend, acuerda lectura y actualización del perfil autenticado, cambio y verificación de correo, asociación de reservas, paginación, filtros y orden. También quedan por acordar propiedad de cada reserva, transiciones, cancelación y modificación, retención y eliminación de datos, revocación de sesiones y acceso a comprobantes. Para la Fase 2.9 conviene conservar las guardas y la exclusión de las rutas privadas de los índices, y verificar las regresiones con la demo deshabilitada.

## Rutas y layouts

| Grupo | Rutas |
| --- | --- |
| `(public)` | `/`, `/restaurantes`, `/sobre-nosotros`, `/privacidad`, `/terminos` |
| `(restaurant)` | `/restaurantes/[slug]`, `/restaurantes/[slug]/reservar` |
| `(auth)` | `/login`, `/registro` |
| `(account)` | `/perfil`, `/mis-reservas` |
| `(booking)` | `/reservas/confirmacion` |
| `(editor)` | `/editor/[restaurantId]`, `/editor/[restaurantId]/preview` |

Los enlaces internos usan `src/config/routes.ts`. El layout raíz comparte idioma y estilos. La plataforma, el restaurante, la autenticación y la cuenta tienen sus propias estructuras. En el editor, el grupo anidado `(workspace)` aloja el editor visual y deja la vista previa en una rama hermana.

Desde `/restaurantes` puedes abrir las fichas de `casa-oliva`, `raiz-norte` y `kumo`. `/restaurantes/restaurante-demo` sigue disponible como alias de Casa Oliva. También puedes probar `/restaurantes/restaurante-demo/reservar`, `/editor/demo-restaurant` y `/editor/demo-restaurant/preview`. Las rutas de cuenta y del editor, incluida la vista previa, requieren autenticación y autorización reales en el servidor antes de producción.

## Límites de la demostración y preparación para publicar

- La reserva de invitado y su comprobante son simulados. El acceso a una reserva real deberá basarse en autorización y persistencia de backend.
- `/login` y `/registro` disponen de formularios validados. `/perfil` y `/mis-reservas` usan la guarda de sesión de demostración. La autorización de datos de cuenta reales se acordará con backend.
- El workspace y la vista previa necesitan autenticación, autorización en servidor y verificación de propiedad o permisos sobre el restaurante. La lectura de borradores y la publicación requieren permisos propios. Backend deberá validar el V1, persistir la revisión publicada de forma transaccional y acordar cómo retirar publicaciones e invalidar las páginas prerenderizadas.
- Antes de un despliegue real, sustituye los adaptadores mock, retira el alias de demostración y valida los DTO antes de convertirlos. La accesibilidad de páginas personalizadas también depende del contraste, orden de encabezados y textos alternativos elegidos en el documento editorial.
- Para integrar reservas reales, quedan por acordar creación, datos mínimos de contacto, reservas de invitado y de cuenta, IDs estables de horario, referencias públicas, estados y transiciones, revalidación y asignación de capacidad, idempotencia y consistencia transaccional ante concurrencia. También hay que acordar recuperación autorizada, cancelación y modificación, protección y retención del contacto, y confirmaciones por correo.

## Responsabilidades

Angel y Luis mantienen esta aplicación. Su alcance incluye el directorio, las fichas públicas, la búsqueda, la disponibilidad y el flujo de reserva. La gestión interna, la API y el análisis de video pertenecen a sus respectivos equipos.

La integración consumirá operaciones públicas o de cliente definidas en `contracts/openapi.yaml` cuando el responsable de backend publique el contrato. Las responsabilidades del monorepo se describen en [Plan.md](../../Plan.md).
