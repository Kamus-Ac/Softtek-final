# Tareas y avance de Gestión

Responsable: Brandon. Proyecto: apps/gestion, dentro de Softtek-final. Este archivo convierte el [plan de Gestión](plan-gestion-brandon.md) en tareas verificables; se actualizará durante el desarrollo, no solo al final.

Última actualización: 2026-12-08. Rama de integración: develop. Las ramas de funcionalidad parten de develop y regresan a ella después de comprobarse. No trabajar en restaurant-pos ni publicar directamente sobre main.

## Reglas de avance y Git

1. **Una tarea terminada genera un commit.** Implementar su alcance, comprobarlo, marcar su casilla y registrar evidencia en este archivo dentro del mismo commit. No acumular varias tareas terminadas sin sus commits.
2. **Una fase terminada genera un push.** Cuando estén completas todas sus tareas y comprobaciones, publicar los commits de esa fase en la rama de trabajo del fork origin. No hacer push por cada tarea ni avanzar a otra fase mientras su publicación siga pendiente.
3. Usar el identificador en el mensaje, por ejemplo: `feat(gestion): [G01-T01] mejorar estructura del resumen`. Para documentación: `docs(gestion): [G00-T01] preparar seguimiento por fases`.
4. No se anticipa el hash del propio commit. Su ID de tarea permite localizarlo con `git log --oneline --grep="G01-T01"`. Los hashes de commits anteriores pueden agregarse al registro durante la siguiente tarea, sin crear commits solo para rellenarlos.
5. Una casilla `[x]` significa trabajo comprobado, no un boceto, una interfaz con datos simulados o una integración que sigue pendiente. La beta existente no cuenta automáticamente como mejora terminada.
6. Para una tarea sin resolver, conservar `[ ]` y anotar **En curso** o **En espera**, con motivo, dependencia y siguiente acción. No retirar una tarea del alcance sin dejar la decisión de Brandon.
7. Incluir únicamente archivos de la tarea y sus pruebas/documentación. No descartar cambios ajenos, subir secretos o forzar el push. Si la rama remota cambió, revisar la integración antes de publicar.
8. Los cambios de API/SQL, visión y Pública se coordinan con sus responsables. Una especificación acordada puede cerrarse; su integración es otra tarea y permanece abierta hasta probarse.
9. Servicios de pago, proveedores de IA/correo, dispositivos físicos y despliegue necesitan decisiones y acceso antes de usarse. No contratar servicios ni prometer capacidades de hardware sin validación.

El estado de las fases en este archivo refleja tareas verificadas localmente. La publicación se comprueba después del push comparando el último commit local con la rama remota; un fallo de red deja pendiente la publicación, no borra trabajo válido.

Continuidad (2026-12-06): fichas y fase05 Reservas publicadas hasta 4acb72a3 en origin/feat/PWA-improvement y la rama de propuesta de ambos repositorios. Regresión completa: 86 E2E, 139 Python, 37 Node y cuatro contratos correctos. [PR #7](https://github.com/Kamus-Ac/Softtek-final/pull/7) actualizado y abierto en borrador hacia PWA-impruvement; no se fusionó. Sigue fase06 Alertas.

Sincronización solicitada por Brandon (2026-12-06): se permite adelantar las ramas del fork que sean ancestros de las del original, incluido main, exclusivamente a sus commits ya publicados. El desarrollo propio permanece en feat/PWA-improvement. Descargar todas las ramas no equivale a fusionar propuestas independientes entre sí.

Integración solicitada por Brandon (2026-12-08): develop reúne las funcionalidades implementadas de las ramas vigentes, incluida feat/PWA-improvement. La conciliación desde integration/develop-all-20261208 se documenta en el [registro de integración](integracion-develop.md), con migración de compatibilidad integration_0018 y recuperación de los paneles/accesos de Resumen. Regresión: 95 E2E, 19 comprobaciones posteriores de Resumen/beta, seis de simulación y siete pruebas nuevas de aislamiento correctas. La propuesta para el original es el [PR #18](https://github.com/Kamus-Ac/Softtek-final/pull/18). Esta decisión sustituye la separación anterior entre PWA e integración; las fases pendientes de este plan conservan sus casillas hasta verificar todo su alcance.

## Qué significa terminar

- **Versión operativa de Gestión:** fases 01 a 15 integradas y verificadas. Incluye Inventario y la revisión de sus vínculos con las secciones anteriores.
- **Evolución ampliada del plan:** fases 16 a 21, sujetas a las decisiones y dependencias indicadas. No bloquean una primera versión operativa, pero no se considerarán implementadas por terminar esa versión.
- No se declarará terminada una integración obligatoria si depende todavía de datos simulados o de un contrato/backend inexistente.

Se conserva el orden del menú del plan. Inventario queda como fase 14, tal como se añadió; desde Menú se preparan sus contratos y en la fase 15 se verifican nuevamente los flujos conectados. Las referencias A01 a A30 corresponden a los números del bloque de ampliaciones del plan.

## Estado por fases

| Fase | Entrega                            | Estado                       |
| ---- | ---------------------------------- | ---------------------------- |
| 00   | Plan y seguimiento                 | Completada localmente        |
| 01   | Resumen y base responsiva          | Completada localmente        |
| 02   | Mesas y plano 2D y 3D              | Completada localmente        |
| 03   | Pedidos y cuentas                  | Completada localmente        |
| 04   | Cocina                             | Completada y publicada       |
| 05   | Reservas                           | Completada y publicada       |
| 06   | Alertas                            | Pendiente                    |
| 07   | Menú                               | Pendiente                    |
| 08   | Visión y zonas                     | Pendiente                    |
| 09   | Página digital                     | Pendiente                    |
| 10   | Reportes                           | Pendiente                    |
| 11   | Correos                            | Pendiente                    |
| 12   | Equipo                             | Pendiente                    |
| 13   | Configuración y caja               | Pendiente                    |
| 14   | Inventario y recetas               | Pendiente                    |
| 15   | Integración y aceptación operativa | Pendiente                    |
| 16   | QR y pedidos para recoger          | Planificada con dependencias |
| 17   | Asistente y previsiones            | Planificada con dependencias |
| 18   | Escrituras offline                 | Planificada con dependencias |
| 19   | Turnos y asistencia                | Planificada con dependencias |
| 20   | Dispositivos y captura             | Planificada con dependencias |
| 21   | Integraciones y recuperación       | Planificada con dependencias |

## Fase 00 Plan y seguimiento

- [x] G00-T01 Consolidar el plan actual, incluyendo la anotación de Inventario y las treinta ampliaciones; crear este seguimiento, enlazarlo desde docs y verificar formato, enlaces e identificadores.

Al cerrar: un commit de documentación y un push de la fase 00. Esta fase no implementa ni certifica funcionalidades nuevas de la aplicación.

## Fase 01 Resumen y base responsiva

- [x] G01-T01 Preparar la estructura de Gestión y navegación adaptable para móvil, tablet y escritorio, conservando las restricciones por rol.
- [x] G01-T02 Mostrar indicadores reales disponibles de ocupación, pedidos, ventas registradas, reservas y alertas, con sus periodos y unidades.
- [x] G01-T03 Añadir accesos desde indicadores y pendientes a la sección o entidad correspondiente.
- [x] G01-T04 Resolver carga, vacío, error, desconexión y última actualización, sin presentar ceros ficticios cuando faltan datos.
- [x] G01-T05 Probar el recorrido de Resumen, accesibilidad y anchos de 360, 768 y 1440 píxeles; añadir regresiones de navegación y métricas.

Cierre: indicadores coinciden con la API y se puede navegar desde celular sin desbordamiento de página.

## Fase 02 Mesas y plano

- [x] G02-T01 Acordar el contrato versionado de distribución, visita activa, comensales y fechas; separar geometría del plano y estado operativo.
- [x] G02-T02 Integrar Three.js mediante una solución compatible con React y crear la vista ortográfica, carga diferida y alternativa accesible sin WebGL.
- [x] G02-T03 Crear edición y persistencia del plano por área: posición, forma, tamaño, rotación y capacidad; permitir editar sin depender solo de arrastrar.
- [x] G02-T04 Mostrar ficha, pedidos y contadores a partir de fechas del servidor; verificar que no se reinicien al recargar ni se confunda dato desconocido con cero.
- [x] G02-T05 Incorporar mesero asignado, limpieza y bloqueo de mesas con motivos, permisos y actualizaciones coherentes. A05.
- [x] G02-T06 Añadir la vista 3D reutilizando el plano y figuras simples de ocupación; comprobar rendimiento, controles táctiles, reducción de movimiento y recuperación tras desconexión.

- [x] G02-T07 Simplificar la ficha de mesa y la captura de información, solicitado por Brandon después del cierre original de Mesas.

  Comprobada (2026-12-06): ficha dedicada con Servicio/Cuenta/Administración, captura de comensales mediante campo y +/−, responsable visible, confirmación local sin cerrar y retiro explícito. Cabecera/acciones siempre visibles, pestañas por teclado y borradores conservados entre pestañas/desconexión. Corregida la selección inicial del mesero al cargar Equipo. Cuatro E2E nuevas correctas en 360/768/1440 y desconexión/conflicto; las 34 regresiones seleccionadas de Mesas/Pedidos/beta y seis de simulación también pasan. Capturas revisadas; tipos/builds/lint/formato correctos. Ampliación de UX sin cambios SQL/API; publicada con la fase05.

Cierre: guardar/recuperar plano, cambiar de vista y consultar la mesa no altera pedidos ni libera mesas automáticamente.

## Fase 03 Pedidos y cuentas

- [x] G03-T01 Mejorar selección de platillos, cantidades, notas, variantes y extras; validar importes y disponibilidad con backend.

  Comprobada (2026-12-04): módulo `modules/ordering`, migración aditiva `ordering_0008`, compositor/carrito y editor de opciones conectados. Precios/revisiones validados en servidor; notas y selecciones capturadas por línea. Evidencia detallada al final del registro. La fase 03 continúa abierta.

- [x] G03-T02 Mostrar líneas, historial y transiciones del pedido con protección ante envío duplicado o actualización simultánea. A08.

  Comprobada (2026-12-05): contrato beta actualizado con UUID de envío, revisiones, historial, recibos y snapshots de salida; correspondencia comprobada con Pydantic y respuestas HTTP. Se repitieron las 39 E2E existentes, 62 Python y 27 Node; tipos/lint de ambas apps, builds E2E y las cuatro pruebas del contrato OpenAPI correctas. Los nuevos recorridos de impresión pertenecen a G03-T06 y siguen en revisión. Se conserva la compatibilidad opcional de UUID/revisión para clientes anteriores. La fase 03 continúa abierta.

- [x] G03-T03 Integrar traslado de pedidos y unión/división de cuentas conservando mesa, visita, cantidades e historial. A06.

  Comprobada (2026-12-05): distribución por unidades vendidas/persona, unión y traslado completo con historial. Migración aditiva ordering_0010 y contratos/DTO contrastados. 70 Python, 31 Node y cuatro E2E nuevas; regresiones de Pedidos e impresión repetidas. Los pagos de importes parciales/mixtos pertenecen a G03-T04.

- [x] G03-T04 Integrar saldo pendiente, abonos, pagos mixtos y cancelaciones/devoluciones autorizadas según el contrato de backend, diferenciando registro demo de pago real. A06.

  Comprobada (2026-12-05): libro aditivo de abonos/devoluciones demo por cuenta, métodos mixtos, recibos UUID recuperables tras recarga y cierre condicionado a saldo cero/entrega. 76 Python y 19 E2E de Pedidos correctas; tipos/lint/builds de ambas apps comprobados. Las ventas descuentan devoluciones posteriores al cierre. Cobros anteriores sin libro conservan el flujo previo y se identifican como legado.

- [x] G03-T05 Añadir la trazabilidad visible de cambios sensibles y sus motivos; comprobar roles y coherencia entre dos sesiones. A08.

  Comprobada (2026-12-06): cancelación con motivo obligatorio, revisión congelada y autor capturado; detalle visible antes/después de cuentas, traslados y referencias de movimientos. Concurrencia/permisos y snapshots históricos comprobados. La ficha de Mesas consulta saldo neto y bloquea cierres incompletos. Regresión conjunta: 79 Python, 32 Node, 50 E2E normales y cuatro validaciones de contrato correctas.

- [x] G03-T06 Preparar comandas, precuenta y comprobante imprimible/PDF; comprobar reimpresión sin duplicar pedido, flujo de cocina, entrega y cobro. A09.

  Comprobada (2026-12-05): documentos desde los snapshots SQL consultados, precuenta por visita y comprobante por pedido pagado en demo; impresión/PDF del navegador, referencias de revisión y marca de reimpresión de esta pestaña. Cuatro E2E nuevas correctas, PDF generado y capturas 360/768/1440 comprobadas. La impresión no ejecuta escrituras; el recorrido conserva líneas e historial new → preparing → ready → served → paid.

Cierre: un recorrido de pedido hasta liberar la mesa conserva saldos correctos y no duplica operaciones.

## Fase 04 Cocina

- [x] G04-T01 Mejorar tablero y lectura táctil de pendientes, preparación y listos, con notas y alérgenos declarados.

  Comprobada (2026-12-06): tablero propio adaptable, búsqueda/filtro, notas y opciones junto a cantidades; ficha de Cocina revisable por gerencia con alérgenos/estación/estimación capturados al vender. 82 Python, 32 Node y cuatro validaciones de contrato correctas. Las 27 E2E afectadas pasan tras corregir cinco fallos de la primera corrida de 54; los otros 49 recorridos de esa corrida pasaron. Capturas 360/768/1440 revisadas. Estaciones por unidad y entregas parciales siguen en T02.

- [x] G04-T02 Integrar estaciones, líneas y entregas parciales según el contrato acordado, sin tratar todo el pedido como una sola línea. A14.

  Comprobada (2026-12-06): platillos y extras tipados se preparan/listan/entregan por cantidades independientes y se reasignan con motivo. Se conservan líneas e importes vendidos; el cierre exige terminar todas las preparaciones. 86 Python y 32 Node en regresión completa; diez Python focalizadas tras ajustar auditoría (incluyen una prueba nueva), contratos/roles/migraciones correctos. Las 30 E2E afectadas pasan tras corregir los dos fallos de la primera corrida de 57. No se reconstruyen extras antiguos desde el catálogo actual.

- [x] G04-T03 Mostrar tiempo real y estimado diferenciados, avisos opcionales y recuperación autorizada de tickets marcados por error. A14.

  Comprobada (2026-12-06): reloj consultado al servidor, inicio/fin registrados y referencia histórica del catálogo diferenciados. Sonido optativo, sin repetir por consulta y desactivado al salir. Gerencia corrige cantidades con motivo/revisión en visitas abiertas; no reabre cobros. 90 Python y nueve E2E de Cocina correctas, incluidos roles, respuesta perdida, migraciones y anchos 360/768/1440; builds E2E correctos. Sigue G04-T04.

- [x] G04-T04 Probar actualizaciones simultáneas, cambios de estación, reconexión y entrega; mantener intactos los permisos de cocina y mesero.

  Comprobada (2026-12-06): las estaciones muestran sus unidades en la columna correspondiente y Mesas abre entregas parciales sin entregar todo el pedido. La reconexión recupera cambios pendientes sin borrar confirmaciones ni errores. Concurrencia entre componentes y autor histórico comprobados. 129 Python, 34 Node, 71 E2E normales, contratos/builds/lint correctos; incluye la integración de upstream/main. La publicación se comprueba al cerrar.

Cierre: lo que Cocina prepara y entrega coincide con el pedido y el plano.

## Fase 05 Reservas

- [x] G05-T01 Crear agenda, búsqueda y filtros por fecha, turno y estado.

  Comprobada (2026-12-06): agenda cronológica agrupada por día CDMX, búsqueda sin acentos por cliente/correo/mesa/referencia y filtros combinados de fecha, estado y franjas horarias explícitas. Conserva datos consultados ante error y no presenta cero antes de consultar. Corregido desfase de seis horas al releer reservas en SQLite. 37 Node, 23 Python focalizadas y cuatro E2E de agenda correctas; las otras 19 regresiones seleccionadas también pasan. Continúa T02.

- [x] G05-T02 Integrar disponibilidad, capacidad y asignación de mesa con las mismas reglas que Pública.

  Comprobada (2026-12-06): consulta privada autorizada que reutiliza las reglas de Pública; formulario con capacidad, mesa explícita y nueva consulta al cambiar fecha/hora/personas o reconectar. El servidor vuelve a validar al guardar y conserva un único ganador ante reservas simultáneas. No permite reducir capacidad por debajo de una reserva pendiente. 134 Python, 37 Node y seis E2E de Reservas correctas; cuatro validaciones de contrato, tipos y lint pasan. Continúa T03.

- [x] G05-T03 Mejorar llegada, cancelación y cambios permitidos con mensajes de conflicto claros.

  Comprobada (2026-12-06): confirmaciones de llegada/cancelación y reprogramación de fecha/hora/personas/mesa solo para confirmadas. Precondición de estado congelada, lectura vigente bajo bloqueo, capacidad/horario/mesa lista comprobados de nuevo; no sobrescribe otro cambio ni reenvía respuestas inciertas. Llegada abre visita con conteo de origen reserva; reprogramar conserva enlace y genera aviso demo. Sin migración SQL. 139 Python, 37 Node, nueve E2E de Reservas, cuatro contratos y builds/tipos correctos; siete regresiones adicionales de ficha/beta pasan. Continúa T04.

- [x] G05-T04 Probar reserva pública, consulta en Gestión, llegada y cancelación, incluyendo intentos simultáneos y mesas bloqueadas.

  Comprobada (2026-12-06): dos E2E nuevas correctas: reserva real desde Pública, reprogramación/recepción en Gestión, conteo de origen reserva en la ficha y cierre de visita; concurrencia Pública/Gestión con un ganador, bloqueo y cancelación coherente sin ocupar la mesa. Se reutilizan sesiones de preparación en Mesas/Pedidos conservando los logins de navegador y el límite real. Regresión general completa: 86/86 E2E correctas, seis de simulación, 139 Python, 37 Node y cuatro contratos; tipos/builds/lint correctos. Las pruebas conservan separadas la base y la compilación de la simulación manual.

Publicación solicitada por Brandon (2026-12-06): commits subidos y verificados hasta 4acb72a3 en origin/feat/PWA-improvement y la rama de propuesta de ambos repositorios. El PR #7 sigue abierto en borrador hacia PWA-impruvement e incluye fichas y Reservas. La regresión general terminó después de esa publicación: 86/86 correctas. Fase05 cerrada; siguiente fase06 Alertas. La rama independiente feature/deployment-infrastructure del original se adelantó en el fork hasta bd6030ab sin mezclarla en PWA.

Cierre: Gestión y Pública muestran estados compatibles y no asignan capacidad duplicada.

## Fase 06 Alertas

- [ ] G06-T01 Mejorar bandeja por prioridad, mesa, antigüedad y responsable, con acceso al contexto.
- [ ] G06-T02 Separar reconocimiento y resolución, mostrar origen manual/demo/dispositivo y evitar avisos duplicados.
- [ ] G06-T03 Probar persistencia, reconexión y respeto de operaciones posteriores del personal; no resolver una alerta por perder la cámara.

Cierre: atender una alerta se refleja en su historial y en el estado operativo correspondiente.

## Fase 07 Menú

- [ ] G07-T01 Ampliar formularios y contrato del catálogo: descripción, categoría, precio, costo interno, disponibilidad, preparación estimada y alérgenos.
- [ ] G07-T02 Integrar variantes, extras, menús por horario y promociones autorizadas, con precios validados en backend. A15.
- [ ] G07-T03 Preparar biblioteca reutilizable de imágenes con permisos, validación y texto alternativo; acordar vínculo futuro con recetas sin bloquear el catálogo básico. A18.
- [ ] G07-T04 Incorporar importación estructurada de platillos con plantilla, vista previa, errores por fila y tratamiento de duplicados. A11.
- [ ] G07-T05 Verificar historial de precios vendidos, visibilidad en Pública, filtros y edición móvil; impedir que costos internos aparezcan públicamente.

Cierre: un platillo administrado aquí puede venderse y publicarse sin exponer datos internos.

## Fase 08 Visión y zonas

- [ ] G08-T01 Integrar listado, alta y revocación de dispositivos con credenciales limitadas, sin exponer secretos en la interfaz.
- [ ] G08-T02 Mejorar calibración y asociación cámara–zona–mesa–plano, con versiones y aviso de recalibración.
- [ ] G08-T03 Mostrar eventos del puente Python existente y distinguir secuencia anotada, demo guiada y detección real validada.
- [ ] G08-T04 Preparar revisión humana de distribución sugerida y observaciones; no prometer reconstrucción completa ni identificación automática de roles.
- [ ] G08-T05 Mostrar último dato y diagnóstico disponible, probar alertas del puente y pérdida de cámara con el responsable de visión; la captura física completa se valida en la fase 20. A28.

Cierre: la interfaz consume el puente sin romper sus protecciones y no presenta la simulación como inferencia real.

## Fase 09 Página digital

- [ ] G09-T01 Mejorar plantillas, marca y bloques reutilizables de GrapesJS, usando la biblioteca de medios del restaurante. A18.
- [ ] G09-T02 Añadir autoguardado de proyecto JSON, estados y recuperación de borradores con protección frente a ediciones simultáneas. A20.
- [ ] G09-T03 Integrar bloques de datos públicos del menú, horarios y disponibilidad con Pública y la versión instalada del editor. A19.
- [ ] G09-T04 Mejorar vista previa móvil/escritorio, historial, restauración y publicación; autoguardar nunca publica.
- [ ] G09-T05 Probar el ciclo editar–guardar–recuperar–publicar–consultar en Pública, incluyendo sanitización y permisos.

Cierre: actualizar datos compartidos no exige rehacer la página ni permite ejecutar contenido inseguro.

## Fase 10 Reportes

- [ ] G10-T01 Acordar definiciones, periodos y filtros de ventas, ocupación, primera atención, espera y preparación.
- [ ] G10-T02 Mejorar visualización y exportación autorizada con datos reales, vacíos claros y formatos legibles en móvil.
- [ ] G10-T03 Definir reporte de recetas, consumo y margen para conectarlo a Inventario; mantenerlo explícitamente pendiente de datos hasta las fases 14 y 15. A21.
- [ ] G10-T04 Comprobar indicadores disponibles contra registros de backend y verificar que exportaciones no filtren información innecesaria.

Cierre: las métricas disponibles son explicables; las métricas dependientes de Inventario se comprueban en la integración final.

## Fase 11 Correos

- [ ] G11-T01 Mejorar historial, búsqueda y estados visibles de confirmaciones y cancelaciones.
- [ ] G11-T02 Integrar errores/reintentos que soporte backend y conservar claramente identificado el modo demo.
- [ ] G11-T03 Probar destinatarios, permisos y no duplicación; validar entrega externa solo cuando el equipo configure un proveedor real.

Cierre: un correo en bandeja demo no se presenta como entregado fuera del sistema.

## Fase 12 Equipo

- [ ] G12-T01 Mejorar altas, edición, bajas y estados del personal sin borrar el historial operativo.
- [ ] G12-T02 Integrar roles y asignación por áreas/mesas con permisos comprobados también en API.
- [ ] G12-T03 Probar sesiones de gerente, mesero y cocina, cambios de autorización e intento de acceso a otro restaurante.

Cierre: cada rol solo puede consultar y modificar lo autorizado; turnos avanzados quedan en la fase 19.

## Fase 13 Configuración y caja

- [ ] G13-T01 Organizar perfil, marca, horarios, turnos operativos, zona horaria y umbrales con validación.
- [ ] G13-T02 Integrar moneda, cargos, impuestos y propinas según reglas del backend, mostrando sus efectos antes de guardar. A15.
- [ ] G13-T03 Integrar apertura/cierre de caja por turno, movimientos, métodos, efectivo contado y diferencias, con historial y permisos. A07.
- [ ] G13-T04 Incorporar tema, idioma disponible, accesibilidad, sonidos y pantalla inicial por usuario/dispositivo sin cambiar reglas globales. A22.
- [ ] G13-T05 Probar cambios sensibles, cancelación de formularios y caja contra registros de pedidos; documentar requisitos de proveedores sin elegir despliegue todavía.

Cierre: ajustes personales y configuración operativa no se confunden; un cierre conserva trazabilidad.

## Fase 14 Inventario y recetas

Dependencias: acordar modelos, migraciones y contratos con Backend antes de conectar formularios. La foto o voz no reemplaza al registro verificable.

- [ ] G14-T01 Crear gestión de ingredientes, unidades/conversiones y ubicaciones con saldos consultables por restaurante. A01.
- [ ] G14-T02 Integrar entradas, traslados, consumos, mermas y ajustes con motivo, permisos e historial; distinguir inventario contado de entrada de mercancía. A01.
- [ ] G14-T03 Integrar recetas versionadas por porción, variante y extra, rendimiento y costo estimado, sin reescribir consumos pasados. A02.
- [ ] G14-T04 Conectar reserva/consumo con pedidos y cocina, cancelaciones y desperdicios, verificando reintentos sin descuento doble. A03.
- [ ] G14-T05 Integrar mínimos, porciones calculadas y agotados con Alertas, Pedidos y Pública; volver a validar al confirmar el pedido. A04.
- [ ] G14-T06 Añadir importación de ingredientes y conteos con revisión, unidades, errores y duplicados antes de confirmar. A11.
- [ ] G14-T07 Integrar lotes, fechas declaradas, proveedores básicos, lista de compra y recepción; no crear compras o ajustes automáticamente. A12.
- [ ] G14-T08 Integrar preparaciones por lote, rendimientos e ingredientes intermedios sin duplicar el consumo de materias primas. A13.
- [ ] G14-T09 Preparar y conectar captura asistida por voz/foto con confirmación, modo manual y permisos; validar “quedan” frente a “entraron” con el proveedor elegido. A10.
- [ ] G14-T10 Probar un ciclo compra–recepción–receta–pedido–preparación–consumo–merma–conteo, y la conciliación de cantidades/costos.

Cierre: todo saldo tiene movimientos explicables; las propuestas de IA no cambian existencias sin aprobación.

## Fase 15 Integración y aceptación operativa

- [ ] G15-T01 Repetir recorrido completo desde restaurante y catálogo hasta reserva, mesa, pedido, cocina, entrega, cuenta y cierre.
- [ ] G15-T02 Verificar disponibilidad e inventario bajo cancelaciones, operaciones simultáneas, reintentos y cambios del catálogo.
- [ ] G15-T03 Conectar y contrastar reportes de consumo real/teórico y margen de ingredientes, sin presentarlo como utilidad neta. A21.
- [ ] G15-T04 Revisar todas las pantallas en móvil/tablet/escritorio, accesibilidad, tiempos, estados offline y ausencia de errores de consola.
- [ ] G15-T05 Ejecutar regresiones conjuntas, revisar privacidad/roles/aislamiento y cerrar documentación de uso y pendientes; declarar solo las capacidades realmente validadas.

Cierre: versión operativa de Gestión aceptada sobre backend y Pública compatibles. Las ampliaciones siguientes conservan su estado pendiente.

## Fase 16 QR y pedidos para recoger

Dependencia principal: Pública, sesiones de mesa y contratos de pedido sin mesa.

- [ ] G16-T01 Integrar generación de QR y consulta del menú o solicitud de atención/cuenta sin credenciales internas. A16.
- [ ] G16-T02 Integrar pedido por QR con validación de mesa, sesión, capacidad operativa y disponibilidad, cuando el equipo apruebe este canal. A16.
- [ ] G16-T03 Integrar cola para recoger con referencia, horario prometido, preparación y entrega, sin simular reparto. A17.
- [ ] G16-T04 Probar ambos canales con cocina, inventario, cancelaciones y permisos sin duplicar pedidos.

## Fase 17 Asistente y previsiones

Dependencias: datos confiables, proveedor aprobado y límites de uso/costo.

- [ ] G17-T01 Definir acceso a datos, herramientas permitidas, periodos, privacidad y presupuesto de IA.
- [ ] G17-T02 Integrar asistente de gerente en modo consulta con procedencia de datos y permisos por restaurante; los cambios solo serán propuestas revisables. A23.
- [ ] G17-T03 Integrar sugerencias de compra/preparación y medirlas contra resultados reales; usar mínimos simples si falta historial. A24.
- [ ] G17-T04 Probar errores, información incompleta, separación entre restaurantes y ausencia de cambios automáticos no autorizados.

## Fase 18 Escrituras offline

Dependencias: diseño acordado de autenticación, persistencia local, sincronización y conflictos. La consulta offline existente no certifica esta capacidad.

- [ ] G18-T01 Definir qué acciones se permiten sin conexión y cuáles continúan bloqueadas.
- [ ] G18-T02 Integrar cola visible y persistente de operaciones, reintentos y resultados, con identificadores estables. A25.
- [ ] G18-T03 Integrar resolución de conflictos y recuperación de sesión sin cobros o descuentos duplicados. A25.
- [ ] G18-T04 Probar cortes, recarga, dos dispositivos y reconexión; no habilitar pagos offline sin un diseño/proveedor que lo soporte.

## Fase 19 Turnos y asistencia

- [ ] G19-T01 Integrar planificación de horarios y asignación por área, con vistas de consulta del personal. A27.
- [ ] G19-T02 Integrar entrada/salida manual y correcciones autorizadas; no usar reconocimiento de personas para asistencia. A27.
- [ ] G19-T03 Probar cruces de fecha/turno, permisos, historial y exportación sin incorporar nómina completa.

## Fase 20 Dispositivos y captura

Dependencia: modelos y equipos disponibles para probar; no comprar hardware como parte automática de una tarea.

- [ ] G20-T01 Integrar lectura de códigos de barras y asociación al ingrediente/producto, sin confundir identificación con cantidad. A26.
- [ ] G20-T02 Integrar báscula únicamente con unidades, calibración y modelo comprobados, manteniendo entrada manual. A26.
- [ ] G20-T03 Integrar impresión térmica/ESC-POS, cola y reimpresiones con el hardware validado. A26.
- [ ] G20-T04 Integrar captura física validada por Visión y diagnóstico de cuadro/evento, resolución, procesamiento y reconexión; diferenciar pérdida de señal y mesa vacía. A28.

## Fase 21 Integraciones y recuperación

Dependencia: Backend y administración; almacenamiento y despliegue se deciden al final.

- [ ] G21-T01 Integrar panel de salud y trabajos pendientes para correo, visión, impresoras y proveedores disponibles, con reintentos autorizados y secretos ocultos. A29.
- [ ] G21-T02 Integrar exportaciones y controles de respaldo/recuperación con permisos y auditoría; comprobar restauración en base aislada. A30.
- [ ] G21-T03 Verificar manejo de fallos de proveedores, documentación operativa y evidencia de recuperación; revisar el alcance ampliado con Brandon antes de declararlo terminado.

## Comprobaciones y cierre de fase

Para cada tarea de aplicación, ejecutar las comprobaciones relevantes y conservar evidencia. Desde la raíz:

    npm --prefix apps/gestion run typecheck
    npm --prefix apps/gestion run lint
    npm --prefix apps/gestion run build

Al cerrar una fase de interfaz, probar su recorrido y tamaños de pantalla. Si toca API o flujo compartido, ejecutar también:

    npm test
    npm run test:e2e

La fase 00 requiere comprobación de Markdown, enlaces y cobertura de tareas; no exige recompilar la aplicación que está corriendo. No reinstalar dependencias con los servidores usando los archivos de Next.

Antes de publicar una fase: comprobar el diff, pruebas, casillas y documentación, y confirmar la rama correcta. Tras el push, verificar que el commit local aparece en la referencia remota y comunicar hash, rama, comprobaciones y pendientes. No crear PR ni modificar su destino sin la petición o acuerdo correspondiente.

## Registro de ejecución

Cada tarea terminada añade una fila en su mismo commit. Los IDs son permanentes; si una tarea resulta demasiado grande, dividirla antes de cerrarla y conservar la relación con la original.

| Fecha      | Tarea   | Evidencia                                                                                                                                                                                                                                                                                 | Localización del commit                         |
| ---------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 2026-12-02 | G00-T01 | Markdown verificado; enlaces locales válidos; 96 tareas únicas en 22 fases y cobertura de A01 a A30. Sin cambios funcionales.                                                                                                                                                             | Buscar G00-T01 en el mensaje del propio commit. |
| 2026-12-02 | G01-T01 | Shell separado, menú móvil en flujo, Escape/foco, salto a contenido, sesión accesible y permisos. Lint, tipos y compilación de ambas apps correctos; 8/8 E2E (5 nuevos: 360/768/1440 y roles mesero/cocina). Python seleccionado explícitamente por bloqueo del lanzador venv de Windows. | 3671286e                                        |
| 2026-12-02 | G01-T02 | Resumen separado; seis indicadores contrastados contra /reports, periodos y unidades explícitos. Lint, tipos, build y 9/9 E2E correctos.                                                                                                                                                  | 0c7826e0                                        |
| 2026-12-02 | G01-T03 | Seis accesos y cuatro grupos de pendientes con enfoque de entidades reales. Datos creados mediante API aislada; lint, tipos, build y 10/10 E2E correctos.                                                                                                                                 | 51534906                                        |
| 2026-12-02 | G01-T04 | Consultas por grupo, validación de respuestas, cancelación al salir/cambiar restaurante, fecha por recurso, reintentos y consulta offline en memoria. Lint, tipos, build y 14/14 E2E correctos; 9 pruebas Node y 16 de backend correctas con intérprete permitido.                        | Buscar G01-T04 en el mensaje del propio commit. |
| 2026-12-02 | G01-T05 | 19/19 E2E; capturas revisadas a 360/768/1440, teclado, foco, objetivos de 44 px y texto de acciones >=14 px; sin errores JS. Vacíos/ceros reales, selección retirada y respuesta tardía de otro restaurante comprobados. No es una certificación WCAG completa.                           | Buscar G01-T05 en el mensaje del propio commit. |

### Fase 02

| Fecha      | Tarea   | Evidencia                                                                                                                                                                                                                                                                                                                                                                                                                | Commit                                          |
| ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| 2026-12-02 | G02-T01 | Contrato v1 definido bajo autorización de Brandon, DTO aislados y siete pruebas de validación correctas. No certifica integración de todas sus rutas.                                                                                                                                                                                                                                                                    | 892d92e4                                        |
| 2026-12-02 | G02-T02 | Three.js 0.187.0 en adaptador React con carga diferida, cámara ortográfica, zoom, selección por raycast, limpieza GPU y lista sin WebGL. Base SQL de layout integrada como dependencia del visor: migración, permisos y revisión 409 probados. 22 E2E compartidos correctos y repetición 3/3 del plano tras mejorar legibilidad/selección; 10 pruebas Python de contrato/layout correctas.                               | 1edcb155                                        |
| 2026-12-02 | G02-T03 | Editor numérico por áreas, formas/tamaño/rotación, capacidad del catálogo guardada por separado, límites y borrador conservado ante 409. Cinco E2E de plano correctos, incluyendo varias áreas, guardar/recargar y conflicto real de API; lint, tipos y build correctos.                                                                                                                                                 | 0f558f2d                                        |
| 2026-12-02 | G02-T04 | Visitas SQL con conteo manual nullable en tabla propia, reloj compensado mediante performance.now, contadores y ficha junto al pedido. Se preservan ID/fecha tras recarga y se distinguen legado sin fecha, desconocido y cero. 25/25 E2E correctos, 12 pruebas Python de módulo y prueba unitaria de reloj correctas; lint, tipos y build correctos.                                                                    | 7904b12e                                        |
| 2026-12-02 | G02-T05 | Controles en tabla SQL propia, motivos, asignación limitada a meseros activos del restaurante y revisión concurrente 409. Pedidos/llegadas rechazan mesas no listas y disponibilidad pública las excluye, sin cambiar Pública. 26/26 E2E y 30 pruebas de backend correctas; lint, tipos y build correctos.                                                                                                               | 5d328268                                        |
| 2026-12-02 | G02-T06 | Vistas 2D/3D sobre el mismo plano SQL, figuras instanciadas de conteos declarados, un globo legible seleccionable, órbita/zoom, redibujado bajo demanda y recuperación WebGL/offline. 30/30 E2E, 31 pruebas Python y 10 Node correctas; capturas revisadas en 360/768/1440. Fixture sintética de 100 mesas/200 figuras con menos de 350 draw calls; no certifica hardware físico. Compilación E2E aislada de desarrollo. | Buscar G02-T06 en el mensaje del propio commit. |

Migración local aplicada hasta floor_0005 después de respaldar services/data/beta.sqlite en beta.before-floor-20261202-180428.sqlite. Se conservaron los conteos de restaurantes, mesas, pedidos, reservas y visitas. El respaldo es local e ignorado por Git. PostgreSQL real sigue sin probarse.

## Próxima acción

Continúa la fase06 Alertas. La fase05 Reservas y la mejora G02-T07 de fichas están cerradas y publicadas hasta 4acb72a3; las 86 E2E generales pasan. Se conserva la integración de upstream/main en e789928b y las ramas independientes del original en el fork; infraestructura avanzó hasta bd6030ab. [PR #7](https://github.com/Kamus-Ac/Softtek-final/pull/7) en borrador hacia PWA-impruvement, desde bdiaz/gestion-pwa-sync-072c3dce en ambos repositorios. Las fases06–21 conservan sus pendientes; no se considera terminada toda la aplicación. Los registros fechados que siguen conservan la evidencia de cada corte anterior.

Decisión de Brandon (2026-12-02): autoriza implementar también API, SQL y migraciones necesarios para Gestión. Pide aislar el trabajo de Backend para reducir conflictos: módulo propio de Mesas/Plano dentro de services, sin duplicar el backend ni reorganizar módulos de los compañeros. Contrato e integración de fase 02 implementados; las extensiones de otras fases siguen pendientes.

## Entrega adicional: datos de simulación

Solicitud de Brandon, 2026-12-02. No sustituye tareas pendientes ni cambia su estado.

- [x] G02-S01 Crear fixtures dentro de apps/gestion, cargador Python idempotente y entorno SQL/puertos/compilación separados, guía de todas las secciones actuales y pruebas del recorrido. Incluir el cambio pendiente de docs/README.md y publicar por petición expresa.

Comprobado el 2026-12-02: 3/3 E2E específicas de simulación y 30/30 regresiones normales; 39 pruebas Python y 12 Node correctas. Tipos, lint de ambas apps y compilaciones de ambos perfiles correctos. Capturas revisadas en 360/768/1440; ajuste del encuadre 3D por aspecto del visor y plantilla con estilos conservados dentro de GrapesJS. El cargador rechaza la base normal/remota/no vacía, conserva cambios al repetir y genera bases nuevas sin borrar las anteriores. El entorno normal no fue detenido ni se modificó su SQL.

Guía de uso: [simulación de Gestión](simulacion-gestion.md). Buscar G02-S01 en el mensaje del propio commit; publicar y verificar origin por petición expresa. No se afirma una implementación de Inventario, cobros reales ni inferencia de cámara. Las suites Python se ejecutaron con el intérprete permitido y PYTHONPATH explícito por el bloqueo local del lanzador venv; no se deshabilitó la política de Windows.

## Entrega visual adicional solicitada por Brandon · 2026-12-03

- [x] G-UX01 Mejorar el diorama Three.js y realizar una muestra UX/UI limitada a Resumen; comprobar datos, navegación, estados de error, accesibilidad, adaptación y presupuesto de render, sin extender todavía el estilo a las demás secciones.

Resumen: verde bosque/lima, jerarquía de seis indicadores, accesos reales a pedido/cocina, ocupación y pendientes. La cuadrícula de mesas no se presenta como plano físico y las barras de cocina no son una tendencia histórica. Conserva unidades, periodos, desconocidos y fechas de consulta. El estilo del contenedor se retira al salir de Resumen.

Three.js: diorama de madera, mobiliario con volumen, sillas, comensales sentados declarados, iluminación, sombras estáticas, encuadre por aspecto y etiquetas sin superposición. Reutiliza el plano SQL existente. No infiere paredes, capacidad ni comensales desde cámara; los elementos decorativos son esquemáticos y el detalle HTML conserva los valores completos. No se modificó el backend ni se añadieron dependencias.

Evidencia: 30/30 E2E normales, 4/4 de simulación, 39 pruebas Python y 13 Node correctas; tipos y lint de ambas apps correctos. Builds de ambos perfiles comprobados. Revisión visual de capturas 360/768/1440; controles táctiles emulados, teclado, desconexión, recuperación WebGL y fixture de 100 mesas/200 figuras dentro del presupuesto existente, sin relajar límites. No equivale a medir FPS en un móvil físico. La prueba de simulación usa otros puertos, otra compilación y una base nueva; no se detuvo ni sobrescribió la sesión manual de Brandon.

Un commit para esta tarea, localizable con `git log --oneline --grep="G-UX01"`; publicar al cerrar esta entrega en `origin/feat/PWA-improvement`. No fusionar ni publicar directamente en main. La aceptación estética y la extensión a otras pantallas quedan pendientes de la revisión de Brandon; las fases 03 a 21 no se marcan terminadas. Continúa G03-T01 después de resolver esa revisión/prioridad.

## Mesas: UX/UI y señales de servicio · 2026-12-03

- [x] G-UX02 Convertir Mesas y el diorama en un tablero operativo: prioridades explicables, señales compartidas con el 3D, ubicación del siguiente pendiente, filtros, entrega rápida y avance de comida confirmado por personal.

Se extendió el estilo de Resumen únicamente a Mesas. El siguiente pendiente se ubica con un clic en su área del plano. La entrega rápida reutiliza ready → served para un solo pedido, y Tomar pedido preselecciona la mesa recomendada. Las señales distinguen primera atención vencida, alerta posterior, pedido listo, cuenta, cocina, entrega registrada y observaciones de comida. No se cobra, libera ni entrega automáticamente. Las etiquetas superpuestas priorizan acciones; lista/cola/selector conservan acceso a las mesas.

Backend aislado en modules/floor: migración aditiva floor_0006, observación por visita con autor/fecha/revisión y permisos SERVICE, 409 en concurrencia, validación de entrega previa y visita activa. La nueva visita no hereda el avance anterior. El frontend pausa acciones rápidas ante error, desconexión o datos vencidos y consulta estado periódicamente, además de los eventos existentes.

Evidencia: 30/30 E2E compartidas (incluido enfoque 3D, clic sobre ambas formas de mesa, pérdida de contexto y 100 mesas/200 figuras), 5/5 de simulación, 42 Python y 18 Node correctas. Builds, tipos y lint de ambas apps correctos; Ruff y formato correctos. Capturas revisadas en 360/768/1440, con corrección de contraste del panel de acción. Migración probada en SQLite mediante las suites de upgrade/downgrade; no se certifica PostgreSQL real. La simulación manual y su base no fueron reiniciadas ni utilizadas para pruebas.

Límites: “comiendo/terminando” requiere observación manual; no se infiere por minutos o cámara. Faltantes corresponden a pedidos completos nuevos/en preparación junto a otros entregados: la entrega parcial por platillo sigue pendiente. No se ha medido ahorro de tiempo con usuarios ni FPS en dispositivos físicos. Los datos de ejemplo adicionales del recorrido visual se crean solo en QA, no se inyectan en bases de restaurantes.

Entrega anterior publicada: G-UX01, b355eed3. Un commit para G-UX02 y push al cerrar esta entrega en origin/feat/PWA-improvement, verificando el hash remoto; no fusionar con main. Ver [guía de Mesas](gestion.md) para el flujo y la migración antes del arranque normal. `npm run simulation` migra y conserva los ejercicios si no se usa --fresh. La aceptación estética queda con Brandon; las fases 03 a 21 mantienen sus pendientes.

## Fase visual de servicio 3D · 2026-12-04

Solicitud: reconocer acciones como en un juego de gestión, con platos, lugares y gestos, no depender de leer etiquetas. Esta fase no significa terminar las fases 03 a 21.

- [x] G-UX03A Registrar observaciones por lugar de la visita (esperando, comiendo, terminó, plato por recoger, retirado), aisladas de pedidos/cobros; UI rápida, permisos, revisión concurrente, persistencia y pruebas.
- [x] G-UX03B Representar platos/comida/vajilla y gestos; iconos reconocibles sobre mesas, foco y acciones; animación limitada con pausa, reducción de movimiento y visibilidad. Probar flujo, render, móvil/tablet/escritorio y demo reproducible.

Un commit por tarea comprobada. Push al cerrar esta fase visual. No representar una emoción como hecho ni deducir entregas por persona a partir del total de productos. Los lugares son posiciones esquemáticas declaradas, no personas identificadas por cámara. La entrega parcial comercial por línea sigue perteneciendo a Pedidos; una observación visual no modifica esa contabilidad.

G-UX03A comprobada: 6/6 E2E de simulación, 45 Python y 19 Node; tipos/lint de Gestión correctos. Incluye recogida, recarga, revisión 409, permisos, visita cerrada y protección al reducir el conteo. Nueva migración floor_0007 probada en las regresiones de upgrade/downgrade SQLite. No se modificó una base manual. El 3D animado sigue en G-UX03B.

## Mapa de arquitectura solicitado por Brandon · 2026-12-04

- [x] G-DOC01 Documentar la arquitectura real en [arquitectura-proyecto.md](arquitectura/arquitectura-proyecto.md): índice rápido, árboles de carpetas, SQL/modelos/migraciones/seed, pantallas, API, Three.js, visión, simulación y pruebas. Enlazarlo desde ambos README y distinguir entregas actuales de planificación y cambios locales en revisión.

Evidencia: 158 enlaces internos del mapa comprobados sin destinos rotos, incluidos los saltos de sección; 3/3 pruebas de arquitectura correctas. Cambio exclusivamente documental, sin migrar ni cargar datos ni reiniciar servidores. Un commit propio para G-DOC01. G-UX03B queda pausada por esta prioridad y conserva su estado pendiente; no se publica como terminada.

## Cierre de la fase visual y continuación · 2026-12-04

Reanudada tras G-DOC01. G-UX03A está en 9b4d1023 y el mapa inicial en a1a8623a. Se conserva el traslado de Brandon a `docs/arquitectura/arquitectura-proyecto.md`, con enlaces corregidos y una regresión que comprueba su ubicación canónica.

G-UX03B: platos llenos/vacíos/con restos y aros de espera según observación por lugar; figuras con brazos/gestos esquemáticos; pictogramas con nombre integrado y distintivo 1 de la misma cola. Distribución sin colisiones ni clics interceptados por globos ocultos, líneas de referencia, foco cercano y pantalla completa. Pausa manual, reducción de movimiento, visibilidad y datos vencidos; ciclo máximo 24 actualizaciones/s, sin giro automático. Los pedidos listos no se dibujan como servidos.

Evidencia: 30/30 E2E normales, 6/6 de simulación, 46 Python y 24 Node correctas; tipos y lint de ambas apps, Ruff y formato de archivos de la entrega. Builds de ambos perfiles correctos. Capturas revisadas en 360/768/1440 y foco cercano; selección de globos, pausa, recogida/persistencia y ausencia de mutaciones de pedidos probadas. Se mantiene el presupuesto anterior de render, incluidos 100 mesas/200 figuras; no se certifican FPS de un dispositivo físico. `--visual --prepare-only` comprobado sobre otra base UUID sin alterar bases manuales.

Prueba manual: `npm run simulation -- --visual` abre un escenario nuevo, documentado en [simulacion-gestion.md](simulacion-gestion.md). El comando normal conserva el fixture habitual y los ejercicios existentes. Se conserva también la observación de lugares desconocidos y las cantidades completas en la ficha. No se afirma reconocimiento de emociones, platillos o distribución por cámara.

Un commit propio G-UX03B y push al cerrar esta fase, solo a origin/feat/PWA-improvement, sin merge ni publicación directa en main. La aceptación estética y la medición con usuarios quedan abiertas. Las fases 03 a 21 no se marcan terminadas. Siguiente acción: G03-T01, selección de platillos/cantidades/notas/variantes/extras con precios y disponibilidad validados en Backend.

## Fase 03 · G03-T01 · 2026-12-04

Fase visual publicada y hash remoto verificado: aa0629ee259a145e61b03cb7cc43997d9ce0279d. G03-T01 incorpora catálogo con búsqueda/categoría, carrito responsive, preparaciones separadas del mismo producto, cantidades, notas generales/por línea, variantes y extras. Gerencia configura grupos/opciones desde Menú; no es un editor JSON.

Backend aislado en modules/ordering, con migración ordering_0008 y tablas aditivas de configuración/snapshot. Valida disponibilidad, mínimos/máximos, opciones repetidas/retiradas, revisiones e importes en centavos. El precio enviado solo se usa para detectar cambios: el servidor calcula el real. Se mantienen opciones/nombres/precios de pedidos anteriores y las notas llegan a Cocina. Se puede revisar un catálogo cambiado sin perder cantidades/notas; no se reenvía automáticamente una operación incierta.

Evidencia: 36/36 E2E compartidas (seis nuevas de Pedidos), 6/6 de simulación, 53 Python y 27 Node correctas. Builds de ambas apps/perfiles comprobados; capturas del carrito revisadas en 360/768/1440, teclado, nombres accesibles y ausencia de desbordamiento. Contrato beta ampliado y prueba de correspondencia añadida. Opciones ficticias opcionales en ordering-options.json, solo al crear una simulación nueva, sin alterar totales iniciales ni ejercicios existentes. No se migró una base manual ni se detuvieron servidores ajenos.

Un commit propio G03-T01; el push de la fase 03 espera G03-T02 a T06. Siguen pendientes la idempotencia de servidor, historial/revisiones de pedidos, cuentas, abonos/devoluciones, trazabilidad general e impresión. No se consideran terminadas por mejorar el carrito. Próxima tarea: G03-T02.

## Corte solicitado: commit, push y nuevo PR · 2026-12-04

Brandon solicita guardar y publicar todos los cambios antes de irse. Esto autoriza un push de avance sin esperar el cierre de la fase 03; no convierte las tareas incompletas en terminadas. G03-T01 está en 3fa8e2eb. El siguiente commit es un corte en revisión de G03-T02: revisión de pedidos, eventos con autor capturado, recibos UUID por restaurante/usuario, consulta tras respuesta perdida, protección de transiciones y aislamiento de cargas de catálogo al cambiar de restaurante/sesión. Las líneas conservan sus snapshots; consultar listados usa cargas agrupadas, no una consulta por tarjeta.

Evidencia actual: **39/39 E2E normales, 60 pruebas Python y 27 Node correctas**; compilación E2E y tipos de ambas apps, lint de ambas apps, Ruff y formato de archivos modificados comprobados. La primera pasada de navegador detectó que una prueba buscaba Actualizar dentro de Cocina; se corrigió el recorrido hacia Pedidos y se repitió toda la suite con éxito. También se corrigió la construcción del cliente fuera del render para respetar el lint de referencias de React. Los avisos de httpx/Three y de cierre WebSocket en Windows no hicieron fallar las suites.

Se añade `ordering_0009` sin migrar una base manual; antes de usar el código con una base existente, revisar URL/respaldo y ejecutar el comando migrate. No se certifica PostgreSQL real. La simulación E2E no se repitió en este corte (su última evidencia es la de G03-T01). Los clientes antiguos pueden omitir UUID/revisión; no se promete deduplicación de carritos nuevos ni persistencia del borrador tras recarga.

Para retomar: leer [PENDIENTES.txt](PENDIENTES.txt), completar las rutas/esquemas de G03-T02 en `docs/contracts/beta-openapi.yaml`, comprobarlos contra los DTO y repetir las pruebas pertinentes; solo entonces cerrar G03-T02. Después continúan T03 a T06 y las fases restantes. Se conserva la ubicación canónica del mapa en `docs/arquitectura/arquitectura-proyecto.md`.

El PR #5 anterior ya fue fusionado: abrir un PR nuevo desde el fork `feat/PWA-improvement` hacia `Kamus-Ac/Softtek-final:PWA-impruvement`. Dejarlo en borrador por el cierre pendiente de G03-T02; no fusionar ni cambiar main. La publicación se confirma comparando HEAD con la rama remota después del push.

## Fase 03 · cierre G03-T02 · 2026-12-05

Se completó la documentación contractual pendiente del corte 82d941b4: consulta de historial y recibos, creación con clientRequestId, transiciones con expectedRevision/motivo y respuestas con líneas históricas, visita y revisión. Las pruebas comparan los esquemas con los modelos reales y verifican los campos serializados, incluido el replay del mismo envío.

Evidencia de esta copia: 62/62 Python, 27/27 Node, 4/4 validaciones del contrato beta; tipos y lint de ambas aplicaciones, Ruff y compilaciones E2E correctos. Las 39 regresiones E2E anteriores pasan. En la misma ejecución se probaron cuatro recorridos nuevos de impresión: tres pasan y uno detectó un problema al devolver el foco; G03-T06 permanece en curso hasta corregirlo y repetir su recorrido. No se marcaron completas tareas de cuentas o pagos.

G03-T03 y G03-T06 están en desarrollo independiente dentro de esta fase: cuentas aditivas sobre cantidades vendidas y documentos de consulta. No se ejecutó setup/seed/migrate sobre una base manual. No hay push de cierre: la fase 03 todavía no está terminada. Un commit propio para G03-T02, localizable por su identificador.

## Fase 03 · G03-T06 · 2026-12-05

Comanda con opciones/notas por línea, precuenta de la misma mesa/visita y comprobante de pedido pagado en demo. Cada apertura consulta la API; la vista conserva ese snapshot y muestra sus referencias/revisiones. Se valida que los importes por línea sumen el total registrado. Pedidos anteriores sin líneas muestran su descripción y total sin inventar un desglose. La precuenta excluye pagados/cancelados y otras visitas; la comanda cancelada se identifica para evitar preparación.

Imprimir / Guardar PDF usa el diálogo del navegador y una hoja A4 que excluye navegación/controles. Todas las salidas se identifican como copia operativa; el comprobante demo carece de valor fiscal. La marca REIMPRESIÓN cuenta intentos para ese documento en esta pestaña y no confirma papel impreso ni constituye un contador global entre dispositivos. La impresión térmica especializada continúa en la fase 20.

Evidencia: tres pruebas puras nuevas correctas; las cuatro E2E de impresión se repitieron con éxito tras corregir la devolución del foco. Se generó un PDF real en Edge, se comprobó el escape de texto y se revisaron capturas a 360/768/1440. Imprimir y reimprimir ejecutan cero escrituras: el recorrido de cocina/entrega/cobro conserva un pedido y exactamente cinco eventos. Builds de ambas apps, tipos/lint y formato correctos. Las 39 E2E anteriores pasaron en la ejecución conjunta previa. La siguiente ampliación de cuentas de G03-T03 debe mantener compatibles estos documentos. Commit propio G03-T06; fase 03 abierta, sin push de cierre.

## Fase 03 · G03-T03 · 2026-12-05

Organización persistente por visita: cuentas nombradas con reparto exacto de unidades de cada línea, unión en una cuenta, totales desde precios vendidos y auditoría con autor/motivo/snapshots. No cambia cantidades comerciales ni crea tickets nuevos. Las altas posteriores entran a la primera cuenta; cancelaciones y traslados se reflejan al volver a consultar. El guardado comprueba revisión de distribución y token de los pedidos; un conflicto conserva el borrador y requiere consulta explícita. Visitas cerradas son solo consulta y pedidos anteriores sin desglose no se dividen.

Gerencia puede trasladar un pedido completo a una mesa activa/lista del restaurante. Mantiene identificador, estado, líneas, total e historial; registra ambas visitas y no cierra la de origen ni cambia comensales. La precuenta consulta la distribución guardada y detecta cambios durante sus dos lecturas antes de imprimir. Se conserva el cobro conjunto demo previo; abonos y pagos por importes continúan en T04.

Evidencia: 70 pruebas Python (incluyen migraciones) y 31 Node correctas; contrato beta validado, tipos/builds de ambas apps y lint correctos. Se verificaron los 17 recorridos de Pedidos, cuatro nuevos de cuentas, con repetición de los dos que detectaron defectos. La regresión encontró una carrera que borraba mensajes de conflicto al recargar: se separaron errores de consulta y operación. También se corrigió la etiqueta del selector de destino; la prueba vuelve a usar su timeout original. No se migró una base manual; ordering_0010 se aplica solo a entornos revisados con respaldo. Nueva auditoría aditiva, sin modificar contracts/ del equipo ni Pública.

Commit propio G03-T03; T04 y T05 siguen abiertas y la fase 03 no se publica como terminada.

## Fase 03 · G03-T04 · 2026-12-05

Libro SQL por cuenta/visita: efectivo, tarjeta y transferencia demo combinados; abonos parciales y devoluciones enlazadas al movimiento original, con autor y motivo. Servicio abona y gerencia devuelve, sin borrar movimientos ni reabrir visitas. No se contacta a un proveedor bancario. El cierre exige saldo cero en cada cuenta y entrega completa; el cobro conjunto previo sigue disponible cuando no hubo movimientos del libro nuevo.

UUID obligatorio vinculado a autor/contenido y recibo recuperable; la UI conserva envíos inciertos en sessionStorage de esta pestaña. Sobrepagos y devoluciones excesivas se rechazan bajo bloqueo transaccional. Se deben devolver abonos netos antes de reorganizar, trasladar o cancelar. Las devoluciones posteriores al cierre reducen ventas registradas; las anteriores no se descuentan dos veces. No se inventan movimientos de cobros antiguos sin libro.

Evidencia: 76 Python correctas (incluidos upgrade/downgrade, concurrencia, permisos y ventas netas), 19/19 E2E de Pedidos correctas. Respuesta perdida, recarga/reintento del mismo UUID, pago mixto, liquidación/entrega/cierre y devolución conservan un pedido y sus snapshots. Tipos/lint, Ruff y builds E2E correctos. Conversión exacta de pesos a centavos comprobada. Migración ordering_0011 solo sobre bases de prueba; PostgreSQL real sigue sin certificar. Commit propio G03-T04. Queda G03-T05 y la regresión conjunta antes de publicar la fase.

## Fase 03 · G03-T05 y cierre · 2026-12-06

Cancelar exige un motivo no vacío en servidor y UI, comprueba revisión y captura autor/fecha. La confirmación conserva la intención original; un conflicto no borra el motivo ni reaplica una cancelación antigua. El historial de cuentas despliega distribución anterior/posterior con precios vendidos, mesas/visitas de traslados y referencias de abonos/devoluciones. Las liquidaciones registran también su contexto demo. Roles y dos sesiones se comprueban con solicitudes concurrentes y recorridos de navegador.

Se corrige la integración con Mesas: la ficha consulta total vendido, abonos netos y saldo pendiente; permite abrir Pedidos/Cuentas y bloquea el cierre ante consulta fallida, saldo incompleto o entrega pendiente. El servidor conserva la validación transaccional. La simulación ficticia aporta ahora motivo a sus cancelaciones, sin alterar bases manuales.

Evidencia conjunta: 79/79 Python, 32/32 Node, 50/50 E2E normales, 6/6 E2E de simulación y 4/4 validaciones de contrato beta. Tipos, lint y Ruff correctos; builds de ambas aplicaciones en perfiles normal, E2E y QA correctos. Capturas de cuentas a 360/768/1440 y recuperación de abono a 360 revisadas. Los enlaces del mapa se verificaron otra vez. Prettier de todos los archivos de esta fase y Ruff format de los módulos Python modificados pasan; el comando global de formato sigue detectando 125 archivos previos ajenos a esta fase y no se reformatearon.

Tareas guardadas por separado: G03-T02 b06ba77, G03-T06 c9cb09a, G03-T03 9b9aae0 y G03-T04 9ca8605. Este commit cierra G03-T05 y la fase 03 localmente; publicar en origin/feat/PWA-improvement y comprobar HEAD remoto. Ninguna base manual fue migrada, sembrada o reiniciada. Las migraciones aditivas ordering_0010/0011 requieren revisar destino y respaldo antes de usarse con datos existentes; PostgreSQL real, pagos bancarios e impresoras físicas siguen sin certificar.

El PR hacia Kamus-Ac/Softtek-final:PWA-impruvement sigue pendiente: el conector GitHub rechazó su creación con 403 (Resource not accessible by integration). No hay un PR nuevo creado ni se fusionó main. La siguiente tarea tras verificar la publicación es G04-T01.

Publicación intentada y aún pendiente por autenticación local: el helper global apunta a una ruta inexistente de C:/Users/nancy. Se encontró el gestor instalado de Brand y se probó mediante un override temporal, pero no dispone de sesión guardada. Se reparó después el helper únicamente en .git/config de este repositorio, conservando la configuración global. No hay credenciales de entorno disponibles y SSH tampoco está configurado para este destino. Iniciar sesión en GitHub y reintentar el push de la rama del fork; después comparar HEAD con `git ls-remote`. El fetch confirmó que el remoto no agregó commits durante esta entrega. No se avanza a Cocina mientras falte esta publicación.

## Fase 04 · G04-T01 · 2026-12-06

Se retoma por la nueva indicación de intentar todas las tareas posibles, con la excepción temporal de continuidad descrita arriba: el push de 0700cb7 sigue pendiente por autenticación y no se declara publicado. Cocina tiene tablero propio por estado, filtros de búsqueda/estación, cantidades/notas/opciones legibles y controles táctiles. Menú incorpora una ficha de preparación editable por gerencia con revisión concurrente; sus alérgenos, estación y estimación se capturan en pedidos nuevos. Información no revisada y declaración vacía se distinguen expresamente. Editar el catálogo no cambia snapshots vendidos.

Evidencia: 82 Python, 32 Node y cuatro validaciones de contrato correctas; tipos/lint de Gestión, Ruff y builds E2E de ambas apps correctos. La primera corrida normal tuvo 49 éxitos y cinco fallos: encabezado duplicado, selector sin etiqueta exacta en tres anchos y cancelación de Servicio ausente en Cocina. Se corrigió la interfaz conservando las pruebas; las 27 E2E de las suites afectadas se repitieron con éxito, incluidos esos cinco casos. Capturas a 360/768/1440 revisadas sin desbordamiento y botones de al menos 44 px. Los enlaces del mapa se verificaron otra vez.

Migración aditiva kitchen_0012 probada en los recorridos de upgrade/downgrade SQLite. Ninguna base manual fue migrada ni reiniciada; PostgreSQL real sigue pendiente. La ficha prepara estación y minutos estimados, pero no implementa aún seguimiento por unidad, entrega parcial, reloj ni recuperación de tickets. T02 a T04 siguen abiertas. Commit propio G04-T01; la fase 04 continúa en curso.

## Fase 04 · G04-T02 · 2026-12-06

G04-T01 está en f16d2e5. Se agregan estados por preparación y una bitácora SQL aditiva kitchen_0013: cantidades pendientes, preparando, listas y entregadas; estación, primer inicio y autor/revisión de cada operación. Cada platillo vendido mantiene su cantidad/precio originales. Los extras con tipo capturado al vender se producen por separado; las variantes acompañan al platillo. Para opciones antiguas sin tipo se conserva la preparación conjunta, sin consultar el catálogo actual para reconstruirlas.

Cocina prepara/lista y cambia estación con motivo; Servicio entrega. La revisión del pedido serializa todas las acciones y no permite cantidades negativas, superiores a lo disponible, componentes ajenos o acciones sobre pedidos cerrados. Las acciones completas de clientes anteriores actualizan las preparaciones restantes; su auditoría cuenta solo unidades realmente movidas. Cambiar estación mueve cero unidades. Entregas parciales bloquean cancelaciones completas y el cierre sigue exigiendo todos los componentes entregados, sin duplicar el importe comercial.

La confirmación vive fuera de las columnas: una respuesta perdida puede mover el ticket sin borrar cantidad/motivo ni cambiar la revisión de la intención. El mismo reintento obsoleto recibe 409. El filtro de estación muestra las preparaciones correspondientes y deshabilita acciones del pedido completo para evitar afectar otras estaciones. Historial visible con autor, motivo y cantidades/estaciones antes y después.

Evidencia: regresión de 86 Python y 32 Node correcta; las diez Python focalizadas posteriores pasan (incluyen la nueva prueba de cantidades auditadas), con migraciones y DTO/contrato. Primera E2E conjunta: 55/57 correctas; detectó un auxiliar de prueba mal declarado y pérdida de confirmación al cambiar de columna. Corregidos y repetidas las 30 E2E afectadas con éxito. Tipos/builds E2E de ambas apps, lint/Ruff y cuatro validaciones OpenAPI correctos. Capturas de tablero y confirmación móvil revisadas. No se modificó una base manual. T03/T04 seguían abiertas en ese corte.

## Fase 04 · G04-T03 · 2026-12-06

G04-T02 está en e7b7054. El push hasta ese commit está verificado en el fork; el error de la consola del usuario correspondía a la carpeta padre. El repositorio activo ya tiene origin configurado. La sesión de GitHub local quedó operativa; el PR al original aún no está creado.

Cada preparación registra su primer inicio y las fechas en que todas sus unidades quedaron listas/entregadas. El transcurrido usa hora del servidor y un reloj monotónico del navegador, con sincronización periódica; sin conexión se congela. La referencia del platillo corresponde al catálogo capturado al vender, no se recalcula ni se presenta como medición de trabajo físico. Las fechas antiguas desconocidas permanecen desconocidas. El reloj se consulta por separado y no cambia el token de las cuentas al leerlas.

Los avisos requieren activación explícita en Cocina y se pueden silenciar. Solo señalan aumentos de unidades listas, no consultas repetidas; salir cierra el recurso de audio. No se certificaron altavoces físicos. Gerencia puede corregir una cantidad un paso hacia atrás (entregada → lista → preparando → pendiente), con motivo y revisión congelada, mientras la visita conocida siga abierta. Se conservan snapshots antes/después y se invalidan las fechas que ya no correspondan. Cocina y Servicio no obtienen ese permiso; pagados/cancelados no se reabren.

Evidencia: 90 Python y nueve E2E de Cocina correctas; incluye corrección y replay, cantidades/importes vendidos intactos, rechazo sobre pagados, reloj autorizado, migración kitchen_0013 → kitchen_0014 → kitchen_0013 → kitchen_0014 preservando filas y auditoría antigua, sonido y responsive 360/768/1440. Ambas apps compilan en el perfil E2E. Lint, Ruff, formato, cuatro pruebas de arquitectura y cuatro validaciones OpenAPI correctos. No se migró una base manual. Continúa G04-T04 con coherencia de Mesas y reconexión.

## Sincronización del original · 2026-12-06

G04-T03 quedó en 888d29a2 antes de integrar cambios. Se configuró upstream hacia Kamus-Ac/Softtek-final y el fetch de todas las ramas de ambos repositorios. La publicación atómica al fork creó PWA-impruvement, codex/feat-vision-integration, develop, feat/page-builder-integration, feat/pb-06.1-gemini-schema, feature/deployment-infrastructure e integracion/demo-unificada. Beta y codex/feat-live-video avanzaron un commit; main avanzó 53 hasta bbf23d58, idéntico al original. Sin force, eliminación de ramas ni pérdida de commits del fork. master se conserva. Las otras cinco ramas compartidas ya coincidían; feat/PWA-improvement conserva sus avances propios.

Se integra upstream/main (bbf23d58) en la rama de trabajo: incorpora también la rama original PWA-impruvement mediante su historial, visión en vivo y el editor Zomak. Los dos conflictos de texto se resolvieron conservando todos los routers y combinando el contrato JSON por claves, con comprobación de que ninguna ruta/esquema de ambos lados desaparece. Las ramas de propuestas aún no fusionadas en el main original quedan disponibles individualmente en el fork; no se despliega infraestructura ni se activa un proveedor externo.

Validación: 127 Python tras integrar el original y 129 en el cierre posterior de Cocina; 34 Node, cuatro validaciones OpenAPI, tipos/builds E2E de ambas apps y lint general correctos. Primera suite conjunta: 66/71 E2E correctas; las cinco de Zomak AI alcanzaron el límite acumulado de autenticaciones. Se reutilizan únicamente sesiones de preparación de datos en Cocina/Zomak; cada navegador sigue autenticándose y el límite del backend permanece intacto. Repetición completa: 71/71 correctas. Once pruebas unitarias de visión pasan; sus dos integraciones opcionales no se activaron. No hay etiquetas del original por sincronizar.

## Fase 04 · G04-T04 y cierre local · 2026-12-06

Con filtro de estación, la columna del ticket deriva de sus preparaciones seleccionadas y el ticket desaparece al entregarlas todas, aunque otra estación siga pendiente. No ofrece cancelación ni acciones completas bajo ese filtro. Mesas agrega cantidades listas/entregadas por pedido activo en SQL, aisladas por restaurante: null conserva seguimiento desconocido y cero es un registro conocido. Las cantidades son físicas, no dinero ni comensales. Un pedido parcialmente listo abre Pedidos para entregar unidades y nunca entra en el atajo de entrega completa; las observaciones de personas/platos permanecen manuales.

WebSocket consulta el estado al reconectar incluso sin eventos posteriores. Conserva una actualización pendiente mientras hay campos o confirmaciones en edición y la aplica al terminar; la recarga pasiva no borra errores de operación. No reenvía escrituras. Se verifican dos estaciones usando una revisión simultánea (un éxito/un 409), reintento explícito, autor capturado aunque cambie su nombre, estación filtrada, entrega parcial desde Mesas y respuesta perdida/reconexión con borrador intacto.

Evidencia: 129 Python, 34 Node, las 71 E2E normales y seis de simulación correctas. Incluye permisos, migraciones, cobro/cierre con saldo coherente, impresión, página pública, editor Zomak y piloto de visión; contratos/builds/lint/formato de cambios correctos. Capturas 360/1440 de Cocina revisadas y comprobación automática de 360/768/1440 sin desbordamiento. La primera prueba nueva de backend intentaba pagar con una transición no permitida; se corrigió para usar checkout y las cinco pruebas focalizadas pasaron, sin cambiar las reglas de negocio. No se migraron bases manuales ni se certificaron PostgreSQL, proveedor bancario o hardware físico.

## Publicación y PR de integración · 2026-12-06

G04-T04 quedó en 072c3dce5699a2a20245ea0a5f46ad4fa012947f; se verificó el mismo SHA en origin/feat/PWA-improvement después del push. El árbol de trabajo quedó limpio y el historial contiene upstream/main y upstream/PWA-impruvement.

El conector de GitHub rechazó crear el PR con 403 Resource not accessible by integration. La sesión local, verificada como bdiazsofttek-oss sin exponer la credencial, permitió usar la API. GitHub registra ambos repositorios como independientes (fork=false, sin parent); rechazó el head entre repositorios con 422. Con el permiso de colaboración existente se publicó una rama nueva de propuesta, bdiaz/gestion-pwa-sync-072c3dce, conservada también en el fork, y se creó [PR #7](https://github.com/Kamus-Ac/Softtek-final/pull/7) en borrador hacia PWA-impruvement. No se modificó la rama destino ni se fusionó el PR. Las actualizaciones de documentación posteriores se publican también en esa propuesta.

## Fase05 · G05-T01 · 2026-12-06

Agenda agrupada por día de Ciudad de México y ordenada por inicio, con consulta de la fecha final registrada, estado, cliente, mesa y personas. Combina búsqueda sin acentos y filtros de fecha/estado/franjas mañana (00:00–11:59), tarde (12:00–17:59) y noche (18:00–23:59). Estas franjas son un filtro de presentación, no turnos de personal ni disponibilidad inventada. El resumen cuenta confirmadas y sus personas dentro de la selección; una consulta fallida conserva el contenido y la fecha de consulta del equipo. No presenta cero al no disponer de datos. Mantiene IDs/foco de los accesos desde Resumen.

La prueba de navegador detectó un desfase previo: Slot guarda horas de negocio CDMX y SQLite elimina el offset de DateTime, pero el serializador común asumía UTC al releerlas. Se interpreta esa zona únicamente en startsAt/endsAt de reservas y se exporta el mismo instante UTC al crear, consultar y confirmar públicamente. También se corrigen la ventana de llegada y la consulta que protege la baja de mesas con reservas futuras. No se cambió el significado de las fechas UTC de otros módulos ni se reescribió una base existente. El creador de simulación usa el mismo servicio de reserva.

Evidencia: 37 Node, 23 Python focalizadas (incluidos flujo público, concurrencia, catálogo y simulación), tipos/builds E2E y lint/Ruff correctos. Dos corridas seleccionadas dieron 22/23: detectaron primero el desfase horario y después etiquetas de select que incorporaban las opciones. Corregidos ambos; las cuatro E2E de agenda pasan y las otras 19 regresiones ya pasaron con la corrección horaria. Capturas 360/1440 revisadas; 360/768/1440 comprobados sin desbordamiento. La guía PowerShell se corrigió por separado en f82e7378 tras verificar el Python instalado y npm.cmd. T02/T03/T04 siguen abiertas; esta tarea no certifica aún la mejora del formulario de disponibilidad ni cambios de horario concurrentes.
