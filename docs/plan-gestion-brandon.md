# Plan de trabajo de Gestión para Brandon

Brandon será responsable de `apps/gestion`. Mejoraremos una sección a la vez, en el orden del menú, desde Resumen hasta Configuración. Cada entrega debe ser usable, responsiva y conservar el flujo real del restaurante.

Este es un plan de mejoras, no una lista de funcionalidades ya implementadas. Los cambios de API, SQL y visión se acordarán con el responsable de `services`; la publicación y los datos compartidos se coordinarán con el responsable de `apps/publica`.

## Forma de trabajar

1. Definir la pantalla y un recorrido pequeño que podamos probar.
2. Acordar los datos que necesita con backend antes de cambiar contratos.
3. Implementar y probar en escritorio, tablet y celular.
4. Revisar juntos el resultado y cerrar la sección antes de comenzar la siguiente.

Si falta una capacidad del backend, puede prepararse un adaptador de prueba identificado como demo, separado de los datos reales. Una integración pendiente debe quedar anotada, no presentarse como terminada.

## Orden de las mejoras

| Paso | Sección        | Entrega principal                                                                                                                                                                                                                                              |
| ---- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Resumen        | Panel del día con ocupación, pedidos, ventas registradas, reservas, esperas y alertas. Accesos a la mesa o pedido que requiere atención, estado de conexión y última actualización. Crear aquí la base visual responsiva que reutilizarán las demás pantallas. |
| 2    | Mesas          | Plano editable, selección de mesa, comensales, contadores y resumen de pedidos. Construir primero la vista plana y después la vista 3D con Three.js sobre la misma distribución. Ver el desglose siguiente.                                                    |
| 3    | Pedidos        | Buscar platillos, cantidades, notas y modificadores; relacionar pedido con mesa y mesero; consultar su historial y realizar entrega, solicitud de cuenta y cobro demo. Las transiciones y los importes los valida backend.                                     |
| 4    | Cocina         | Tablero de pendientes, en preparación y listos; tiempos por pedido, prioridad por demora y avisos de actualización. Preparar filtros por estación sin inventar tiempos reales a partir de estimaciones.                                                        |
| 5    | Reservas       | Agenda por fecha y turno, búsqueda, capacidad, llegada, cancelación y asignación de mesa. Evitar reservas superpuestas y mantener la misma disponibilidad que consume la web pública.                                                                          |
| 6    | Alertas        | Bandeja por mesa, antigüedad, prioridad y responsable. Distinguir reconocer una alerta de resolver su causa; evitar duplicados y permitir abrir la mesa afectada.                                                                                              |
| 7    | Menú           | Catálogo completo de platillos con fotos, categorías, precio de venta, costo interno, preparación estimada, disponibilidad, variantes y alérgenos. Ver prioridades abajo.                                                                                      |
| 8    | Visión y zonas | Asistente de cámaras y calibración, relación zona–mesa–plano, estado del dispositivo y validación de eventos. Reutilizar el puente Python existente; incorporar detección automática gradualmente con el equipo de visión.                                     |
| 9    | Página digital | Mejorar bloques de restaurante, menú y reservas en GrapesJS; vista previa móvil/escritorio, borrador, historial y publicación. Coordinar el resultado con Pública y preservar la sanitización del servidor.                                                    |
| 10   | Reportes       | Filtros por fechas y turnos; ventas, ocupación, primera atención, espera y preparación. Aclarar cada métrica, mostrar información faltante y preparar exportación sin exponer datos personales innecesarios.                                                   |
| 11   | Correos demo   | Historial de confirmaciones y cancelaciones, estados de envío y errores. Mantener visible el modo demo; preparar la interfaz para un proveedor real gestionado por backend.                                                                                    |
| 12   | Equipo         | Altas, bajas, roles y asignación a áreas/mesas. Impedir acciones no autorizadas tanto en interfaz como en API; dejar turnos avanzados para una ampliación posterior.                                                                                           |
| 13   | Configuración  | Perfil y marca, horarios/turnos, zona horaria, moneda, impuestos/cargos, umbrales de atención, notificaciones y preferencias de visualización. Organizar por grupos, validar y confirmar cambios sensibles.                                                    |

Restaurantes, visible para el administrador de la plataforma, no forma parte de este recorrido de gerente. Se mantiene compatible; cualquier ampliación se coordina aparte.

## Mesas con Three.js

La propuesta es una representación operativa del restaurante, similar a un videojuego de gestión, pero alimentada por datos del sistema. Los personajes serán símbolos de ocupación, no reconstrucciones ni identidades de clientes.

Usaremos como opción propuesta Three.js con React Three Fiber y utilidades de Drei. Fiber permite integrar escenas Three.js en React; al implementarlo habrá que elegir versiones compatibles con el React instalado, sin usar una versión experimental por defecto. Ver [documentación de Fiber](https://r3f.docs.pmnd.rs/getting-started/introduction).

### Entregas dentro de Mesas

1. **Plano editable:** áreas, mesas, capacidad, forma, tamaño, posición y rotación; límites y elementos fijos colocados manualmente. Guardar la distribución por restaurante en SQL mediante la API. Una cámara ortográfica permite comenzar con aspecto de plano 2D, como describe el [código oficial de Three.js](https://github.com/mrdoob/three.js/blob/dev/src/cameras/OrthographicCamera.js).
2. **Estado operativo:** colores acompañados de texto/iconos; número de comensales confirmado o estimado; mesero asignado y pedidos activos. Al tocar una mesa se abre una ficha, no se depende de pasar el cursor.
3. **Contadores y globos:** ocupada desde, espera hasta primera atención, espera desde la última atención y tiempo del pedido. Mostrar un globo breve en la mesa y el detalle en un panel; no colocar todos los datos encima del plano.
4. **Vista 3D:** reutilizar posiciones e identificadores del plano, agregar volumen, sillas y figuras simples de comensales; navegación controlada y animaciones discretas. No simular desplazamientos como si fueran seguimiento real.
5. **Preparación para cámara:** definir desde esta sección cómo se vinculan plano, cámara y zonas. La integración de captura/calibración/detección se completa en el paso 8, sin bloquear Mesas por la IA.

Los relojes partirán de fechas guardadas por backend y de la visita activa, no de contadores que se reinician al recargar. El navegador actualizará su presentación con un reloj compartido; WebSocket notificará cambios, no tendrá que emitir un evento por segundo y mesa.

La detección estable de ocupación podrá iniciar la visita cuando backend soporte y valide ese evento. Hasta entonces, la ocupación se confirma manualmente. El puente actual exige una mesa previamente ocupada y no debe saltarse esa protección.

**Cierre de Mesas:** guardar y recuperar el plano; seleccionar una mesa; conservar tiempos al recargar; reflejar pedidos y actualizaciones; cambiar de vista sin alterar datos; permitir consulta alternativa sin WebGL. La ausencia de imagen nunca libera ni cobra una mesa automáticamente.

## Cómo acercar el plano a lo que ve la cámara

Empezaremos con una distribución manual confiable. Después podremos proponer posiciones a partir de una imagen y pedir al gerente que las corrija y confirme. No prometer reconstrucción automática completa desde una sola cámara: hay perspectiva, partes ocultas y falta de escala.

El asistente de calibración relacionará puntos visibles del suelo con el plano, separando esas coordenadas de los polígonos de mesas en la imagen. Una homografía sirve para transformar puntos entre planos; no recupera por sí sola paredes, alturas o muebles ocultos, ni permite proyectar indiscriminadamente superficies a distinta altura. Ver [OpenCV sobre homografías](https://docs.opencv.org/4.x/d9/dab/tutorial_homography.html).

SAM puede segmentar/seguir objetos y Grounding DINO proponer detecciones por texto; no aportan por sí solos toda la geometría del restaurante ni identifican de forma fiable quién es mesero. El equipo de visión debe validar esas capacidades. El avance local de [services/vision](../services/vision/README.md) ya procesa secuencias anotadas y envía eventos; todavía no equivale a captura en vivo ni a clasificación automática completa.

Prepararemos datos compartidos para:

- Distribución versionada y transformaciones de cada mesa, independientes de su estado operativo.
- Visita activa, fechas de ocupación/atención, comensales y resumen de pedidos.
- Cámara, zona, calibración y versión; recalibración si cambia el encuadre o se mueve una mesa.
- Origen manual/demo/detector, confianza y fecha de observación. Un dato desconocido se muestra como desconocido, no como cero.
- Eventos con identificadores y orden temporal, aprovechando la deduplicación y prioridad de operaciones manuales del puente existente.

No se extenderán los formatos de ingesta sin acordar el contrato con backend. El 3D solo representa estados autorizados por ese backend. Las credenciales de dispositivos y el procesamiento de video no pertenecen al frontend; no se agrega reconocimiento facial.

## Catálogo de platillos

Primero: nombre, categoría, descripción, imagen, precio de venta, costo interno, minutos estimados de preparación y disponibilidad. Distinguir precio de venta de costo de producción: el costo interno nunca debe publicarse en Pública.

Después: variantes/tamaños, extras, alérgenos, horarios de disponibilidad y vista previa del platillo publicado. Validar archivos y permisos de edición. Conservar en el pedido el precio aplicado al vender, aunque el catálogo cambie después.

Recetas, ingredientes, proveedores e inventario podrán ser una ampliación posterior, no un requisito para terminar la primera versión del catálogo. El tiempo estimado ayuda a priorizar; el tiempo real se obtiene del historial de cocina.

## Diseño responsivo y PWA

- Móvil: menú lateral plegable, tarjetas legibles y detalle de mesa en panel inferior; tablet: plano y controles táctiles; escritorio: plano y detalle lateral.
- Probar al menos anchos de 360, 768 y 1440 píxeles, sin desbordamientos de página ni acciones que solo funcionen con hover. Ofrecer botones para editar posiciones además de arrastrar.
- Mantener navegación por teclado, foco visible, etiquetas y estados que no dependan solo del color; respetar reducción de movimiento.
- Cargar el motor 3D solo en Mesas, reutilizar geometrías y limitar efectos/resolución en dispositivos modestos. Evaluar renderizado bajo demanda según la [guía de rendimiento de Fiber](https://r3f.docs.pmnd.rs/advanced/scaling-performance).
- Conservar la consulta offline existente, mostrando última sincronización y datos desactualizados. No habilitar pedidos/cobros offline hasta diseñar autenticación, cola, idempotencia y resolución de conflictos con backend.

## Referencias del repositorio de ejemplos

Los ejemplos están en ramas separadas, no todos en master:

| Rama                                                                                                             | Referencia para el trabajo                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [Sistema-de-gestion](https://github.com/bdiazsofttek-oss/Ejemplos_ProyectoFinal_Softt/tree/Sistema-de-gestion)   | POSR: revisar necesidades de catálogo, cocina, mesas y operación offline para diseñar soluciones propias.                              |
| [creacion-de-paginas](https://github.com/bdiazsofttek-oss/Ejemplos_ProyectoFinal_Softt/tree/creacion-de-paginas) | GrapesJS: bloques y experiencia del editor; conservar la integración existente, sin trasladar el monorepo completo.                    |
| [vision-de-video](https://github.com/bdiazsofttek-oss/Ejemplos_ProyectoFinal_Softt/tree/vision-de-video)         | SAM en video: referencia para el responsable Python; reutilizar el contrato del puente, no instalar el motor de inferencia en Gestión. |

La [licencia PSAL del ejemplo POSR](https://github.com/bdiazsofttek-oss/Ejemplos_ProyectoFinal_Softt/blob/Sistema-de-gestion/LICENSE), sección 2, contempla desarrollo, pruebas, demostraciones y usos educativos. El plan permite evaluar y adaptar componentes útiles de POSR para esta fase, sin trasladar su stack ni sustituir Next, SQL o el backend Python.

Cada reutilización conservará licencia, avisos y atribuciones, y registrará archivo de origen, versión y cambios realizados. Antes de publicar código derivado en GitHub o desplegarlo, revisar las condiciones de forks y redistribución de las secciones 2 y 5 y las restricciones comerciales/SaaS de la sección 4; no relicenciar código copiado automáticamente bajo la licencia del proyecto. Estas condiciones no dependen únicamente de que una publicación se considere oficial. Revisar también las licencias específicas de cualquier otro componente o modelo que se integre.

## Criterio para cerrar cada sección

- Flujo principal conectado y probado, con carga, vacío, error y desconexión claros.
- Datos persistentes, permisos y aislamiento por restaurante verificados; sin romper Pública ni el puente de visión.
- Pantalla revisada en móvil y escritorio y prueba automatizada proporcional al cambio.
- Desde Gestión: `npm run typecheck`, `npm run lint` y `npm run build`; para cambios de contratos o flujo cruzado, ejecutar también las pruebas del backend y E2E desde la raíz.
- Registrar pendientes reales y hacer un commit pequeño antes de avanzar. El destino del PR se acuerda con el equipo según su rama de integración actual.

**Primera tarea:** mejorar únicamente Resumen y su estructura responsiva, con las métricas actuales de la API y enlaces a Mesas, Pedidos y Alertas. Three.js se aborda al comenzar Mesas.
