# Simulación precargada de Gestión

Datos ficticios en [apps/gestion/simulation](../apps/gestion/simulation). Permite probar el flujo **actual** de las aplicaciones con la API Python y SQL reales; no es un mock del navegador ni implementa las fases pendientes.

## Iniciar

Con las dependencias del proyecto ya instaladas, desde la raíz de Softtek-final:

    npm.cmd run simulation

Abre Gestión en http://127.0.0.1:5184 y Pública en http://127.0.0.1:5185/la-terraza-simulacion. API local: http://127.0.0.1:3151/docs. La primera carga compila ambas apps antes de abrir los servidores.

Usuario de Gestión: admin@simulation.test. Contraseña para todas las cuentas de este entorno: simula1234. Son credenciales públicas de demostración, nunca deben usarse en un despliegue real. En Windows, si el lanzador del venv está bloqueado, usa primero la selección de intérprete y PYTHONPATH documentada en [README](README.md); no reinstales dependencias mientras los servidores las usan.

También hay mesero@simulation.test, mesera@simulation.test, cocina@simulation.test y plataforma@simulation.test. En Pública usa cliente@simulation.test para consultar una reserva asociada. Para comparar roles, abre ventanas privadas o perfiles distintos; iniciar otra cuenta en el mismo origen reemplaza la sesión de esa ventana.

La guía desplegable de simulación aparece al entrar y sobre las secciones. Sus accesos respetan el rol: no conceden permisos de gerente a cocina o meseros.

## Datos incluidos

| Área                 | Estado precargado                                                                                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Restaurante y equipo | La Terraza, perfil editable, gerencia, dos meseros, cocina, administración y cliente                                                                       |
| Mesas                | Diez mesas en Salón/Terraza; plano SQL 2D/3D; Mesa 1 libre para un recorrido nuevo; Mesa 2 sin atender/conteo desconocido; Mesas 7/8 en limpieza/bloqueada |
| Menú                 | Siete productos: seis disponibles y uno inactivo; importes en centavos MXN                                                                                 |
| Pedidos y cocina     | Siete pedidos: nuevo, preparando, listo, entregado, dos pagados y uno cancelado; totales y líneas persistentes                                             |
| Visitas y reportes   | Fechas relativas a la primera carga; cinco visitas activas y tres cerradas; ventas demo iniciales de $865 MXN y cuatro pedidos activos                     |
| Reservas y correo    | Dos reservas futuras y una cancelada; cuatro mensajes en bandeja local, sin envío externo                                                                  |
| Alertas y visión     | Alerta sin atender, zona ilustrativa y fuente de fotogramas existentes; inferencia marcada como falsa                                                      |
| Página digital       | Plantilla publicada y versión inicial restaurable; editor, borrador, vista previa y publicación disponibles                                                |

Los contadores parten de fechas almacenadas. Un segundo arranque no renueva esas fechas ni vuelve a poner una mesa en su estado inicial. Las reservas serán de mañana/pasado mañana respecto de la **primera** carga; si la base envejece, crea una nueva simulación.

## Recorrido sugerido

### Escena visual de servicio 3D

Para iniciar otra instancia con ejemplos de lugares/comida/vajilla:

    npm run simulation -- --visual

Detén antes únicamente tu simulación anterior con Ctrl+C si ocupa 3151/5184/5185. Esta opción siempre crea una base con UUID y conserva las anteriores; no restablece ni inyecta datos en tu restaurante de práctica. No requiere `--fresh`. Las bases UUID no se reutilizan al arrancar luego sin opciones.

Entra a Mesas, abre el plano y cambia a Vista 3D. Mesa 1 tiene fin de comida/recogida; Mesa 3 combina comida, vajilla y espera observadas; Mesa 4 tiene lugares esperando; Mesa 5 conserva un pedido listo para llevar en Terraza. Revisa la leyenda, usa Ubicar siguiente o el selector para acercarte y pulsa un globo para abrir la ficha. Registrar entrega sigue siendo una acción explícita.

Los ejemplos adicionales están en [visual-service.json](../apps/gestion/simulation/visual-service.json). Su carga Python reutiliza reglas reales de pedidos y visitas, pero los hechos son ficticios y manuales. Los reportes de esta variante incluyen dos pedidos demo adicionales: no esperar los totales exactos del fixture normal.

Para preparar solamente otra base visual, sin compilaciones ni servidores: `npm run simulation -- --visual --prepare-only`. Esto verifica la carga; no inicia ni selecciona esa base para un arranque posterior.

### Flujo general

1. Consulta Resumen y el plano 2D/3D de ambas áreas.
2. En Mesa 1, toma un pedido. En Cocina pásalo por preparación/listo/entregado. Regresa a Mesas, solicita cuenta y registra cobro demo. Verifica la mesa libre y el total nuevo en Reportes.
3. En la página pública, consulta disponibilidad para mañana y confirma una reserva. Comprueba Gestión y Correos demo; cancela con el enlace de confirmación.
4. Edita un platillo, revisa el menú público y comprueba que un producto inactivo no se ofrece.
5. En Página digital guarda un borrador, previsualiza, publica y consulta Pública. Restaurar una versión modifica el borrador, no publica automáticamente.
6. En Visión elige una mesa libre/lista y prueba llegada, espera, atención y platillo. La zona es ilustrativa, no una calibración medida sobre ese restaurante ficticio.
7. Prueba el resto de secciones y los roles desde la guía. Bloqueo/limpieza debe impedir nuevas ocupaciones y asignaciones.

Son operaciones locales de prueba. Cobro demo no mueve dinero; la bandeja no envía correo; los botones de visión no ejecutan SAM/DINO. Inventario/recetas, pagos mixtos, caja por turno, división de cuentas, escrituras offline, inferencia real, dispositivos físicos y las otras ampliaciones de [Tasks gestión](Tasks%20gestion.md) siguen pendientes. Una carga de datos no certifica esas funciones.

## Persistencia, aislamiento y repetición

- El arranque habitual usa services/data/gestion-simulation.sqlite, ignorada por Git. La carga es idempotente: no sobrescribe lo que cambies al practicar.
- Para comenzar otra instancia con los datos iniciales, detén la anterior con Ctrl+C y ejecuta:

      npm run simulation -- --fresh

  Crea una base con nombre UUID y conserva la anterior. No borra archivos. El siguiente arranque sin --fresh vuelve a la base habitual, no a la UUID. No se ofrece restauración sobre una base en uso.

- Para preparar únicamente la base habitual, sin servidores ni compilación:

      npm run simulation:prepare

- Puertos, CORS y direcciones públicas se fijan a loopback 3151/5184/5185. Las apps se compilan en .next-simulation; no sobrescriben .next ni .next-e2e. No ejecutar dos simulaciones al mismo tiempo con estos puertos/directorios.
- El cargador CLI solo admite SQLite con el nombre reservado bajo services/data y entorno development/test. Rechaza beta.sqlite, PostgreSQL y otras rutas; el lanzador valida antes de migrar. No existe una ruta HTTP de carga/reset ni se modifica npm start/setup para cargar estos datos.
- Los frontends no leen SQL ni importan Python: el lanzador entrega fixtures al módulo services/src/restaurant_backend/modules/simulation, que reutiliza los servicios existentes. Los tokens de sesión/reserva y hashes se generan al cargar y no se guardan en el JSON ni se publican.
- La aplicación normal puede seguir corriendo en 5174/5175/3150. Son bases y orígenes del navegador diferentes. La simulación se sirve solo en la computadora local; no es un entorno de despliegue.

## Modificar datos y comprobar

Edita fixtures.json para cambiar el escenario inicial y recorrido.json para las instrucciones. Usa --fresh para probar modificaciones sin sobrescribir ejercicios anteriores. Los IDs de fixture son propios del entorno sim-brandon. El cargador rechaza una base no vacía que no sea la simulación.

`ordering-options.json` precarga porción y acompañamientos opcionales para Tacos de setas en una **simulación nueva**. No cambia cantidades, precios base ni reportes iniciales; las opciones solo añaden importe cuando se seleccionan. Los ejercicios existentes no se actualizan al reiniciar: usa `--fresh` para probar el escenario nuevo y conservar la base anterior. También puedes configurar opciones en Menú sobre tu restaurante de práctica.

    npm run test:simulation

Prueba el arranque completo con una nueva base aislada, flujo pedido–cocina–cobro, reserva pública, editor, roles y anchos 360/768/1440. Incluye capturas de Resumen y del tablero de Mesas. El escenario de QA añade observaciones de comida y pedidos entregados/pendientes para comprobar señales, entrega rápida, filtros y persistencia al recargar, sin modificar los datos de tu simulación manual. Las pruebas normales siguen con npm run test:e2e y no se sustituyen por este recorrido.

El perfil de QA usa 13151/15184/15185 y compila ambas apps en `.next-simulation-qa`: puede convivir con una simulación manual, sin detenerla ni reemplazar su compilación/base. `--qa` siempre crea una base nueva, incluso sin `--fresh`, y no reutiliza servidores con datos desconocidos. No ejecutar dos suites de simulación simultáneamente. Para una revisión manual aislada se puede ejecutar `npm run simulation -- --qa`.

Las bases UUID de pruebas también se conservan localmente y están ignoradas. No contienen clientes reales. Las pruebas no certifican PostgreSQL, pagos externos, correo externo, cámara real ni hardware físico.
