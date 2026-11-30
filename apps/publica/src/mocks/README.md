# Datos de demostración

Los nombres, direcciones y contactos de estas fichas se usan en escenarios ficticios. Los correos usan un dominio reservado y las imágenes apuntan a una ilustración local. [Dominios de ejemplo de IANA](https://www.iana.org/help/example-domains)

| Restaurante | Slug | Ubicación | Cocina y menú |
| --- | --- | --- | --- |
| Casa Oliva | `casa-oliva` | San Pedro Garza García, Nuevo León | Italiana tradicional. Bruschetta, tagliatelle y tiramisú, entre otros. |
| Raíz Norte | `raiz-norte` | Monterrey, Nuevo León | Mexicana contemporánea. Esquites, tacos de costilla y pan de elote, entre otros. |
| Kumo | `kumo` | Monterrey, Nuevo León | Japonesa. Edamame, ramen de miso y mochi, entre otros. |

Cada menú incluye tres categorías ordenadas y seis productos con precios en unidades menores de MXN. Uno de los productos de cada menú tiene `isAvailable: false`.

## Organización

- `restaurants.ts` relaciona cada ficha con su menú y sus horarios comerciales mediante los modelos de dominio.
- `menus.ts` contiene el menú de cada restaurante. Los identificadores de categorías y productos son estables.
- `opening-hours.ts` cubre días cerrados, jornadas continuas, intervalos separados y cierres después de medianoche.
- `availability.ts` define escenarios semanales por restaurante. Cada horario tiene una capacidad de grupo ficticia. Los escenarios funcionan para fechas futuras sin depender de la fecha actual.

Los adaptadores de `features/restaurants/services/` y `features/availability/services/` son los consumidores de estos archivos. Las rutas del servidor obtienen los servicios desde `src/lib/data-services.ts`. Las pantallas reciben modelos de dominio.

## Verificación manual

Ejecuta `npm run dev` desde `apps/publica` y abre `/restaurantes`. Sigue los tres enlaces, comprueba que `/restaurantes/restaurante-demo` muestra Casa Oliva y que `/restaurantes/no-existe` devuelve el 404. El formulario del alias de reserva envía la consulta al slug canónico de Casa Oliva.

Para revisar los resultados de los adaptadores desde código de servidor, llama a `dataServices.restaurants.list({ query: "RAIZ" })` y a `dataServices.restaurants.getMenu("rest-raiz-norte")`. La búsqueda devuelve Raíz Norte y el menú contiene tres categorías con dos productos cada una.

En `dataServices.availability.getAvailability`, usa el identificador `rest-casa-oliva` y estos casos con fechas locales en formato `YYYY-MM-DD`:

| Consulta | Resultado esperado |
| --- | --- |
| Un martes válido y 2 personas | Tres horarios. |
| El mismo martes y 6 personas | Un horario. |
| Un lunes válido y 2 personas | Resultado con `slots: []`. |
| Un martes válido y 7 personas | Resultado con `slots: []`. |
| Un identificador desconocido con una consulta válida | `null`. |
| Una fecha inexistente o un grupo de 0 personas | Rechazo con `RangeError`. |

Los horarios simulados se devuelven como instantes RFC 3339 en UTC (`Z`) junto con `America/Mexico_City` para mostrarlos en la zona del restaurante. Los tres escenarios usan horas UTC que caen en el mismo día local y reglas semanales independientes de la apertura habitual. Los resultados son ficticios y se calculan sin persistencia.

| Restaurante | Días simulados | Horarios UTC y grupo máximo ficticio |
| --- | --- | --- |
| Casa Oliva | Martes a sábado | 19:00 para 4, 20:30 para 2 y 23:00 para 6 |
| Raíz Norte | Miércoles a domingo | 18:30 para 2 y 21:00 para 6 |
| Kumo | Jueves a sábado | 23:30 para 4 |

La pantalla web de reserva usa estos escenarios. Un jueves futuro con dos personas muestra horarios en los tres restaurantes. Con siete personas, los tres devuelven una lista vacía.

El adaptador simulado de reservas vuelve a consultar ese mismo horario antes de confirmar y emite una referencia de demostración por solicitud aceptada. Los escenarios se calculan a partir de los fixtures semanales. Para probar conflictos, las pruebas pueden hacer que el servicio controlado retire un horario antes de confirmar.
