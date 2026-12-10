# Proyecto gestión

**Raíz:** apps/gestion. React, Next App Router y TypeScript estricto, siguiendo la organización de feat/publica-discovery.

Desde esta carpeta:

    npm ci
    npm run dev

Abre http://127.0.0.1:5174: la primera pantalla es la landing de negocios de Zomak System (`src/features/landing/business/`, antes en Pública); **Log in** lleva a /acceso, **Begin** desliza hasta visión con IA, gestión centralizada y plataforma pública (enlace directo para el equipo) y, con una sesión guardada, se entra directo a Gestión. El backend Python debe estar activo en 3150; no hace falta iniciar la web pública para desarrollar mesas, pedidos o cocina. Copia .env.example a .env.local solo si necesitas cambiar las direcciones públicas.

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

## Muestra de diseño de Resumen · diciembre 2026

El piloto visual se limita a Resumen: navegación verde bosque, acentos lima, tarjetas de indicadores, accesos a pedido/cocina, ocupación y pendientes. La clase `dashboard-shell` se retira al cambiar de sección; no se extendió el diseño al resto de Gestión ni a Pública. Mantiene los periodos, estados sin datos y avisos de consulta anteriores. La vista rápida de mesas es una cuadrícula sin escala, no el plano físico; las barras de cocina comparan cantidades actuales, no una serie histórica. No hay porcentajes de crecimiento ni ventas inventadas.

El salón 3D tiene una mejora independiente: mobiliario con volumen, sillas, figuras sentadas según comensales declarados, piso procedural, sombras estáticas y etiquetas que evitan superponerse. Reutiliza coordenadas/rotación del plano existente, sin inferir paredes desde cámara. El borde solo delimita el área configurada. Las sillas y figuras son esquemáticas (máximo ocho por mesa); los valores completos o desconocidos se consultan en el detalle accesible. La geometría repetida se agrupa con instancias. La ampliación de servicio descrita abajo añade movimiento limitado y pausable; la vista 2D sigue sin animación continua. No se incorporaron modelos ni texturas externos.

Para ver estos cambios en una simulación ya abierta, detener solo ese arranque y volver a ejecutar `npm run simulation` desde la raíz, en la terminal con el intérprete Python permitido si aplica. No usar `--fresh` si se quieren conservar los ejercicios. Se recompilan ambas apps y se mantiene la base habitual de simulación.

## Mesas y plano

Para practicar con datos ficticios sin alterar tu base habitual, consulta [simulación precargada](simulacion-gestion.md). El comando npm run simulation abre un entorno independiente con plano, pedidos, reservas, equipo y página digital.

El frontend queda en src/features/floor (Zomak-Go reutiliza su visor 2D/3D: tras cambiar el motor ejecuta `node scripts/sync-floor-scene.mjs`, ver [publica.md](publica.md)) y su backend en services/src/restaurant_backend/modules/floor. Consulta [contrato y límites del módulo](arquitectura/mesas-plano.md) antes de modificar sus rutas o persistencia; no requiere crear otro servidor ni otra base.

1. En Mesas, entra como gerente y pulsa Editar distribución. Crea un área con medidas en metros y coloca las mesas del catálogo mediante coordenadas, tamaño, forma y rotación. Guardar el plano no ocupa ni libera mesas; cambiar capacidad es una operación separada del catálogo.
2. Abre Mostrar plano 2D; cambia entre Vista 2D y Vista 3D. Comparten el mismo plano SQL. En 3D puedes girar arrastrando, mover/acercar con dos dedos o usar los botones. El selector Globo informativo muestra el detalle de una mesa sin cubrir las demás con globos.
3. Pulsa una mesa o usa su tarjeta con teclado para consultar visita y pedidos. Los contadores parten de fechas del servidor; una mesa antigua sin fecha muestra Sin fecha. El número declarado de comensales puede ser desconocido o cero y nunca se deduce de la capacidad.
4. La ficha separa **Servicio**, **Cuenta** y **Administración**. En Servicio registra **Comensales presentes** con el campo o los botones +/− y **Guardar comensales**. Gerente/admin asigna un mesero activo en Responsable. Estos guardados conservan la ficha abierta y muestran su resultado junto al formulario; cambiar de pestaña conserva los borradores.
5. En Cuenta consulta saldo/abonos, abre pedidos y cuentas, solicita la cuenta o registra el cobro demo y libera. Administración contiene limpieza/bloqueo con motivo para mesas libres y la configuración de nombre/capacidad. Retirar la mesa requiere una confirmación explícita. Las mesas no listas se excluyen de nuevas asignaciones públicas y de ocupación/pedidos; cambiar el plano no modifica estos estados.

La cabecera, las pestañas y las acciones de servicio permanecen visibles al desplazar el contenido en móvil. Las pestañas admiten flechas izquierda/derecha, Inicio y Fin. Sin conexión se conserva lo capturado y se pausan escrituras; un conflicto de asignación/disponibilidad conserva el borrador y exige descartarlo/revisar antes de volver a guardar. Los contadores, el conteo declarado y la capacidad siguen siendo conceptos separados. El rediseño no modifica contratos ni requiere migraciones SQL.

Las figuras 3D son esquemáticas (máximo ocho por mesa), no personas detectadas. El conteo completo sigue visible en el globo/ficha. No existe reconstrucción automática desde cámara en esta fase. La lista permanece disponible sin WebGL; sin conexión se permite consulta, no nuevas escrituras. Si se pierde el contexto gráfico, oculta y vuelve a abrir el plano para reintentarlo.

El guardado de distribución/controles valida una revisión; un conflicto 409 requiere recargar/revisar, no sobrescribe silenciosamente. Las pruebas de este recorrido están en tests/gestion-floor.spec.js y services/tests/test_floor_*.py.

## Mesas como tablero de servicio · diciembre 2026

Mesas continúa el estilo del piloto visual de Resumen, sin extenderlo a las otras secciones. El plano tiene señales de acción, una cola sugerida y filtros por mesa/responsable, pendientes, entregas y mesas asignadas al usuario.

1. Mira la tarjeta **Empieza por aquí**. El orden es: primera atención vencida según el umbral del restaurante; pedidos listos; primera atención o alerta posterior; cuenta; pedidos en cocina; terminación confirmada. Dentro de cada grupo se usa la fecha más antigua; los registros sin fecha quedan al final. Es una regla explicable, no una ruta óptima de meseros.
2. **Ubicar siguiente en 3D** abre el área que contiene esa mesa y su globo. Los aros y etiquetas comparten las mismas reglas que la lista. Las etiquetas que se superponen se ocultan priorizando las acciones; la cola y el selector mantienen el acceso a todas. Sin distribución guardada no se inventa una ubicación.
3. **Tomar pedido** abre el formulario con la mesa sugerida seleccionada. **Confirmar entrega** registra un solo pedido listo, completo, sin entrar a Cocina. Confirma solo después de llevarlo físicamente: no entrega todos los pedidos de la mesa ni modifica precios/cobros. El detalle muestra los platos de los pedidos aún nuevos o en preparación.
4. **Comiendo**, **Terminando** y **Sin confirmar** son observaciones opcionales del personal en la ficha de la mesa. Se guardan por visita en SQL, con hora, autor y revisión. Para afirmar un avance debe existir una entrega registrada; se pueden corregir y no se heredan al liberar/ocupar de nuevo la mesa. La cocina no puede cambiarlas. Un conflicto entre sesiones requiere actualizar.

Una entrega no confirma que el cliente esté comiendo, y los minutos transcurridos no prueban que haya terminado. “Falta entregar” considera pedidos o unidades entregadas junto a otras pendientes. **Unidades listas para llevar** abre Pedidos para confirmar cantidades por preparación; la entrega rápida completa solo se ofrece para pedidos completamente listos. Estas señales no detectan faltantes mediante cámara ni solicitan la cuenta, cobran o liberan mesas.

El estado se consulta por cambios de la app, cada 30 segundos con la pestaña visible y al volver a ella, con límite de diez segundos por petición. Datos vencidos (más de 45 segundos desde la consulta válida), error o desconexión pausan las acciones rápidas y muestran aviso en el visor/tablero. Se conserva la lista accesible sin WebGL. No se ha medido todavía el ahorro de tiempo con usuarios reales: esta entrega reduce navegación, no certifica tiempos de operación.

**Actualización local:** la secuencia incluye `floor_0006` (avance general) y `floor_0007` (lugares). Con respaldo y URL revisada, detener el servidor y ejecutar desde la raíz `uv run --project services python -m restaurant_backend.cli migrate` antes del arranque normal. Si Windows bloquea el launcher del venv, usar el intérprete y PYTHONPATH permitidos descritos en [README](README.md), ejecutando `& $env:RESTAURANT_PYTHON -m restaurant_backend.cli migrate`. `npm run simulation` ya aplica las migraciones y conserva la base de práctica; no requiere `--fresh`.

## Señales y platos por lugar · diciembre 2026

En la ficha, abrir **Lugares y platos · observación manual**. Tras declarar comensales se puede marcar cada lugar como esperando, comiendo, terminó, plato por recoger o retirado; dejarlo sin observación no inventa un estado. Comida/vajilla usada requieren una entrega previamente registrada. El guardado es por visita, con permisos y revisión concurrente.

En 3D, el aro vacío representa espera observada, el plato con comida representa comiendo, el vacío representa terminó y la vajilla con restos representa recogida pendiente. Retirado no muestra plato. Los gestos son señales de interfaz, no emociones ni movimientos detectados. Se representan hasta ocho lugares; la ficha conserva todos los declarados.

Los globos usan libreta (tomar pedido), reloj de arena (espera), campana con marca (llevar pedido), platos apilados (recoger), plato/cubiertos (comida) y recibo (cuenta). El distintivo **1** identifica la siguiente prioridad de la cola cuando está en el área visible. Icono y nombre no se solapan; las líneas conectan el globo desplazado con su mesa. Si no caben todos, se priorizan acciones: la lista y el selector conservan acceso completo.

Pulsa un globo para abrir la ficha, **Ubicar siguiente en 3D** o el selector para acercar el foco, y **Centrar plano** para volver al salón. **Ampliar sala** usa pantalla completa si el navegador lo permite. **Ocultar etiquetas** despeja los globos sin quitar mobiliario/platos. La animación se limita a 24 actualizaciones/s y se puede pausar; respeta reducción de movimiento y se detiene fuera de pantalla, en pestaña oculta o con datos vencidos.

**Confirmar platos recogidos** modifica solo la observación: no entrega pedidos, no cobra, no libera la mesa ni cambia su disponibilidad. Un pedido listo se señala como pendiente de llevar, no se dibuja como comida ya servida. Las observaciones por lugar son independientes de las entregas por preparación de Pedidos/Cocina y no se rellenan automáticamente con ellas.

## Pedidos: catálogo, carrito y preparaciones

**+ Pedido** y **Tomar pedido** abren un catálogo con búsqueda/categoría y carrito. Añadir el mismo platillo otra vez crea otra preparación: cada línea conserva su cantidad, variante, extras y nota. Los adicionales son por unidad; el total se expresa en MXN. Cocina y Pedidos muestran las notas/opciones de cada línea.

Desde **Menú → Variantes y extras**, gerencia puede crear hasta ocho grupos por producto, con hasta veinte opciones por grupo. Una variante permite una selección; extras permite varias hasta su máximo. Un grupo obligatorio exige al menos una opción. Las opciones retiradas no se ofrecen, y un grupo obligatorio sin alternativas disponibles impide pedir el producto. Los cambios se guardan con revisión: un 409 conserva el borrador del editor.

El servidor calcula los precios desde SQL, valida producto/opciones/mesa y compara precio/revisión con los consultados al abrir el carrito. No acepta un precio libre del navegador. Ante un precio cambiado, **Actualizar catálogo** conserva cantidades/notas y pide revisar el nuevo total. Las opciones retiradas requieren revisión explícita; no se sustituyen por otras. Los pedidos anteriores mantienen el nombre/precio/opciones capturados al crearlos.

La selección por línea conserva lo vendido; las entregas por preparación se explican en Cocina y la organización de cuentas abajo. Inventario sigue pendiente. No hay escrituras offline ni reenvío automático. La página pública continúa mostrando su catálogo base, sin un carrito de opciones.

Migración aditiva: `ordering_0008`, en `services/migrations/versions/0010_ordering_options.py`. Validar URL/respaldo y aplicar `migrate` antes de usar código nuevo con una base existente. Las pruebas migran únicamente sus bases temporales.

### Historial y envíos

Pedidos y Cocina muestran la revisión y permiten desplegar **Historial del pedido**, con estados, autor capturado y fechas CDMX. Los pedidos anteriores a esta auditoría se identifican como tales: no se inventan usuarios ni eventos históricos. Los datos iniciales nuevos de simulación se etiquetan como ficticios.

El carrito conserva un `clientRequestId` UUID mientras está abierto. Repetir el mismo contenido con esa clave y usuario recupera el pedido existente; cambiar el contenido o usuario produce 409. Si se pierde la respuesta, se consulta el recibo antes de mostrar **Envío confirmado** y se bloquea otro envío desde ese carrito. Si no hay confirmación, revisar Pedidos y reintentar el mismo borrador: no abrir otro suponiendo que el primero falló. No se guarda el borrador al recargar ni se deduplican carritos nuevos con otra clave.

Las transiciones de Pedidos/Cocina y la entrega rápida de Mesas envían `expectedRevision`. Ante conflicto se pide actualizar; no se reaplica una intención antigua automáticamente. Ambos campos siguen siendo opcionales para clientes anteriores, que no obtienen esa protección si no los envían.

**Cancelar** abre una confirmación con motivo obligatorio. Conserva la revisión del pedido al abrirla: si otra sesión lo cambió, el servidor rechaza la intención anterior y el motivo queda visible para revisarlo. El historial conserva autor, fecha y motivo; Cocina no obtiene permiso de cancelación. Esta obligación también se aplica a clientes anteriores de la API.

Requiere la migración aditiva `ordering_0009` en `services/migrations/versions/0011_ordering_history.py`. GET `/api/restaurants/{rid}/orders/{oid}/history` consulta el historial autorizado; GET `/api/restaurants/{rid}/order-requests/{request_id}` solo devuelve el recibo al usuario que registró ese envío. Los esquemas y respuestas se documentan en `docs/contracts/beta-openapi.yaml` y se contrastan con los DTO en las pruebas. G03-T02 quedó comprobada el 5 de diciembre de 2026. No se certifica PostgreSQL real.

### Comandas, precuenta y comprobantes

Cada tarjeta de Pedidos/Cocina ofrece **Comanda**. Servicio puede abrir **Precuenta de mesa** para los pedidos pendientes de la misma visita y, después de registrar el cobro demo, **Comprobante demo** por pedido. Los importes usan los precios vendidos, no el catálogo actual. Cancelados/pagados no se incluyen en una precuenta; una comanda cancelada se identifica expresamente.

**Imprimir / Guardar PDF** abre el diálogo del navegador: elegir impresora o guardar como PDF. La hoja excluye controles y navegación. La vista conserva la revisión consultada al abrirla; cerrarla y abrir de nuevo obtiene los cambios posteriores. Todas las salidas son copias operativas; el comprobante demo no tiene valor fiscal. La marca de reimpresión cuenta intentos del mismo documento en la pestaña actual, no trabajos físicos ni copias de otros equipos. Imprimir nunca reenvía un pedido ni registra pagos. La impresión térmica especializada sigue pendiente.

### Organizar cuentas y trasladar pedidos

**Organizar cuentas** abre la visita del pedido: añade cuentas con nombres, distribuye las unidades vendidas y guarda con motivo. La suma de cada platillo debe coincidir exactamente con su cantidad; su precio es el vendido. **Unir en una cuenta** prepara la unión; pulsa Guardar para persistirla. La precuenta incluye las agrupaciones guardadas. Nuevos pedidos entran a la primera cuenta; vuelve a consultar si se cancela o traslada un pedido. Un conflicto conserva tu borrador; **Descartar borrador y consultar** recupera el último estado. El historial registra autor, fecha y motivo.

En **Detalle del cambio**, la organización muestra las cuentas anteriores y posteriores con sus unidades y precios vendidos. Los traslados muestran mesas/visitas de origen y destino; abonos y devoluciones conservan sus referencias. Cambiar el catálogo después no reescribe estos snapshots.

**Trasladar pedido**, reservado a gerencia, mueve el pedido completo a otra mesa lista del mismo restaurante. Conserva estado, cantidades/precios e historial. La visita de origen queda abierta y los comensales no se trasladan automáticamente: revisa los conteos en Mesas. No admite pedidos pagados/cancelados, mesas bloqueadas o pedidos anteriores sin visita identificada.

Esta entrega organiza unidades por cuenta; los pagos por importes se explican abajo. No equivale a una entrega parcial en Cocina. Migración aditiva `ordering_0010`; revisar destino/respaldo antes de usarla con una base existente. Las pruebas utilizan otras bases.

### Abonos, pagos mixtos y devoluciones demo

Guarda primero la distribución. En **Organizar cuentas → Abonos y pagos mixtos**, pulsa **Abonar a…**, captura pesos para uno o varios métodos y un motivo. Se admiten abonos parciales y diferentes personas/importes en la misma cuenta, hasta su saldo pendiente. Efectivo/tarjeta/transferencia son registros demo, no cargos reales. Gerencia puede devolver parcial o totalmente un abono con referencia y motivo; no se borran movimientos.

Si una respuesta se pierde, se consulta el recibo. Si no se confirma, **Reintentar mismo envío** conserva los importes y el identificador. Recargar y abrir de nuevo esa visita en la misma pestaña recupera el envío incierto. No registrar otro suponiendo que falló. Los movimientos muestran autor, fecha, método y motivo.

**Cerrar visita con saldo liquidado** exige saldo cero y pedidos entregados. Abonar no entrega ni libera la mesa. Para reorganizar/trasladar/cancelar con abonos netos se requiere su devolución previa. Una devolución posterior al cierre reduce las ventas registradas sin reabrir la visita ni generar deuda nueva. El comprobante del pedido conserva el total vendido; el libro de la visita muestra sus devoluciones.

La ficha de **Mesas** consulta total vendido, abonos netos y saldo pendiente de la visita. **Abrir pedidos y cuentas** lleva al detalle para completarlo. Una consulta fallida o sin conexión bloquea el cierre; con movimientos del libro se exige saldo cero. Sin movimientos se conserva el cobro conjunto demo anterior. El servidor vuelve a comprobar saldo y entrega al cerrar.

Los cobros anteriores sin libro se identifican como tales y no obtienen devoluciones inventadas. Requiere la migración aditiva `ordering_0011`, revisando destino/respaldo. No se ha certificado PostgreSQL real ni un proveedor bancario.

### Pruebas de esta entrega

`npm run test:e2e -- tests/gestion-ordering.spec.js` compila el perfil E2E y selecciona los recorridos de Pedidos; sin argumentos sigue ejecutando toda la suite. Las pruebas puras están en `tests/order-draft.test.js` y las del módulo Python en `services/tests/test_ordering.py`.

## Cocina: tablero y declaraciones de preparación

El tablero separa **Pendientes**, **En preparación** y **Listos**, con búsqueda por mesa/platillo/nota y filtro por estación. Cada ticket muestra cantidades vendidas, opciones, nota general y notas por platillo. La ausencia de información de alérgenos se presenta como desconocida; una declaración vacía del catálogo no certifica ausencia de trazas.

Gerencia abre **Menú → Ficha de Cocina** para declarar alérgenos, estación y minutos estimados de preparación. Guardar comprueba la revisión; ante conflicto se conserva el formulario y **Descartar y consultar ficha** obtiene la versión actual. La declaración se captura en cada línea de pedidos nuevos y no cambia retroactivamente al editar el catálogo. Debe incluir las opciones que correspondan; no hay un cálculo automático de alérgenos por ingrediente.

Las acciones completas mantienen sus permisos: Cocina prepara y marca listo; Servicio entrega. Preparación y entrega se pausan ante error de consulta o desconexión. Las cancelaciones de Servicio conservan confirmación, motivo y revisión; no se admite cancelar el pedido completo si ya tiene alguna preparación entregada.

Requiere la migración aditiva kitchen_0012. Las pruebas utilizan bases temporales; antes de migrar datos existentes, revisar URL y respaldo. La declaración solo se administra y consulta en Gestión; no se presenta como integración terminada del catálogo público.

### Estaciones y entregas por unidades

En Cocina o Pedidos, **Preparación por unidades** distingue unidades vendidas de preparaciones físicas: dos platillos con un extra seleccionado producen dos platillos y dos extras, conservando una sola línea de venta y su precio. Las variantes forman parte del platillo. Los pedidos anteriores sin tipo de opción conservan las opciones juntas; no se reconstruyen extras a partir del catálogo actual.

Usa **Preparar unidades**, **Marcar unidades listas** o **Entregar unidades**, captura la cantidad y confirma. Cocina no entrega; Servicio no prepara ni cambia estación. **Cambiar estación** requiere motivo y conserva cantidades. Con un filtro de estación, las acciones del pedido completo quedan deshabilitadas y las acciones por preparación siguen disponibles. Sin filtro, los controles anteriores actúan sobre lo que falte del pedido.

Con una estación elegida, la columna corresponde a sus preparaciones: pueden estar listas aunque otras estaciones sigan pendientes. Cuando todas sus unidades se entregan, el ticket deja de aparecer en ese filtro. Las cancelaciones completas requieren quitar el filtro. Mesas muestra las preparaciones listas/entregadas registradas y dirige las entregas parciales a Pedidos; no marca todo el pedido como entregado por llevar solo una parte.

El **Historial de preparaciones** muestra autor, motivo, revisión y estado anterior/posterior. Si se pierde una respuesta, la confirmación conserva tu intención aunque el ticket cambie de columna. Consulta el resultado antes de repetir: el reintento con la revisión anterior se rechaza y no mueve unidades otra vez. Cierra la confirmación y revisa el ticket para iniciar una intención nueva. No hay reenvíos automáticos ni escritura offline.

Una reconexión consulta el estado actual aunque no lleguen eventos nuevos. Si hay una confirmación o campo en edición, aplaza la actualización hasta cerrarlo o quitar el foco; no sobrescribe el borrador ni borra un error de operación. La revisión enviada sigue siendo la consultada al abrir, por lo que una intención antigua puede recibir conflicto y requiere revisión.

Una preparación lista puede entregarse aunque otras sigan pendientes. El pedido se considera entregado cuando lo están todos sus componentes; el cobro mantiene esa condición y el saldo correspondiente. Requiere kitchen_0013. API: POST orders/{id}/production/{itemId}, con componente/cantidad/revisión; GET orders/{id}/production-history para su bitácora, dentro del restaurante autorizado.

### Tiempos, avisos y correcciones

El ticket muestra antigüedad desde recepción y cada preparación su primer inicio registrado. **Inicio a todas listas** se congela con la fecha real del registro; mientras faltan unidades se muestra el transcurrido. La referencia en minutos es la declarada en el catálogo al pedir, para el platillo completo; los extras no heredan una estimación propia. No mide actividad física ni calcula una hora prometida de entrega. Registros antiguos sin fechas no muestran ceros inventados.

El reloj se sincroniza con el servidor y se congela sin conexión. **Activar avisos de Cocina** requiere pulsación explícita: avisa al aumentar las unidades listas, sin repetirse por actualizar. **Silenciar avisos de Cocina** lo desactiva; salir de la sección cierra el audio y exige activarlo de nuevo. El navegador y el equipo deben permitir sonido.

Gerencia dispone de **Corregir registro**; para tickets completamente entregados, abre **Revisar tickets entregados**. Selecciona el estado marcado por error, cantidad y motivo. Cada corrección retrocede un paso, conserva auditoría y exige revisión/visita conocida abierta; no modifica cantidades ni precios vendidos. No permite reabrir pedidos pagados/cancelados ni visitas cerradas. Un conflicto conserva la intención para revisarla antes de volver a enviar.

Requiere kitchen_0014, aditiva y sin inventar fechas históricas. GET kitchen/clock suministra la hora autorizada fuera del documento del pedido. La regresión de G04-T03 comprobó 90 Python y nueve E2E de Cocina, con datos temporales.

## Reservas: agenda y horarios

La **Agenda de reservas** agrupa por día de CDMX y ordena cronológicamente. Combina **Filtrar por fecha**, **Turno (franja horaria)**, **Estado de reserva** y búsqueda por cliente/correo/mesa/referencia. **Hoy (CDMX)** selecciona el día del equipo convertido a CDMX; **Limpiar filtros de reservas** vuelve a mostrar todos los registros consultados. Las franjas indicadas no son turnos de empleados. El resumen de personas previstas considera únicamente confirmadas de la selección, no ocupación real.

Ante error se conserva la última consulta y se pausan acciones; la fecha de consulta corresponde al reloj del equipo y se identifica como tal. No hay persistencia offline de reservas personales. Las fechas de inicio/fin suministradas por la API son instantes UTC; la agenda las muestra en CDMX. En SQLite, el servicio interpreta el horario local que Slot almacena sin offset, evitando que una reserva de 14:00 aparezca a las 08:00 después de recargar. Esta corrección no migra filas ni altera las fechas de otros módulos. La consulta pública y la ventana de llegada usan el mismo instante.

**+ Reserva** consulta las mesas disponibles mediante la API privada y aplica las mismas reglas de horario, capacidad, bloqueos y solapamiento que Pública. Cada cambio de fecha/hora/personas invalida la consulta anterior; hay que seleccionar una mesa expresamente. Guardar vuelve a comprobarla bajo el bloqueo del restaurante: si otra reserva la ganó, conserva el borrador y pide consultar otra vez. No se reduce la capacidad de una mesa por debajo de una reserva pendiente. El correo queda en la bandeja demo.

El formulario conserva sus datos ante desconexión y exige nueva consulta al reconectar. Si se pierde la respuesta al guardar, bloquea otro envío y permite cerrar para revisar la agenda; no reintenta automáticamente. Este control pertenece al formulario abierto, no es una garantía de idempotencia entre dispositivos.

**Marcar llegada** y **Cancelar reserva** abren una confirmación con cliente, horario y mesa. Solo una reserva confirmada permite esas acciones. Un conflicto o una respuesta incierta conserva el contexto, impide repetir y permite **Volver y actualizar agenda**. Llegada exige mesa libre/lista, capacidad suficiente y una ventana desde 90 minutos antes del inicio hasta el final reservado; abre la visita con comensales de origen **Reserva declarada**, sin convertirlos en detección ni reemplazar una declaración manual existente.

**Cambiar horario o mesa** permite modificar fecha/hora/personas/mesa de una confirmada. Hay que consultar y elegir mesa nuevamente; la consulta excluye esa misma reserva pero el guardado vuelve a comprobar bloqueos y solapamientos. Conserva cliente, referencia y enlace de confirmación; añade un aviso a Correos demo. Si otra sesión cambió la reserva, conserva el borrador y requiere cerrar/consultar el estado actual antes de volver a intentarlo. Llegadas, canceladas y completadas no se reprograman.

El contrato usa `expectedVersion`: huella determinista del estado consultado, no contador de revisiones ni historial. Es obligatorio al reprogramar; la transición lo admite opcional por compatibilidad, pero Gestión siempre lo envía. La lectura posterior al bloqueo del restaurante recupera el estado persistido, incluso si la solicitud pública ya había consultado la reserva para validar su enlace. No hay migración SQL nueva.

## Pruebas generales sin interferir con desarrollo

Desde la raíz, npm run test:e2e compila ambas apps en .next-e2e, usa puertos 13150/15174/15175 y una base temporal. El arranque normal sigue usando .next y 3150/5174/5175. No es necesario recompilar la app normal después de cada E2E; no ejecutar dos pruebas E2E a la vez usando los mismos puertos/directorios. Instalar dependencias todavía requiere detener los servidores que usan esos archivos en Windows.

En esta máquina la política de Windows bloquea el lanzador Python de services/.venv. Se ejecutaron las mismas suites de npm test seleccionando un intérprete 3.12 permitido y agregando las dependencias del venv y services/src a PYTHONPATH; no se deshabilitó la política del equipo. Esta excepción local no cambia el entorno Python estándar del proyecto.
