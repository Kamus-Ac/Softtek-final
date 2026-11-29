# ADR 001 · Adoptar GrapesJS Core para el desarrollo del constructor

**Decisión vigente al 29 de noviembre de 2026**. Adoptar GrapesJS Core **0.23.9** como motor de edición de desarrollo para el catálogo V1. Mantener el renderizador React y el contrato de contenido separados del motor. Demostración local sobre `experiment/grapesjs`, con la implementación de la Fase 1.6.5 presente en el árbol de trabajo inicial sobre `04bc80b`.

## Problema y alternativas

El producto necesita editar páginas con bloques de restaurante, anidamiento, estilos por dispositivo, recuperación de borradores y una salida React apta para renderizar en servidor. Los datos operativos se resuelven en servidor con el restaurante asociado y se mantienen fuera del documento editorial.

| Alternativa | Evaluación |
| --- | --- |
| GrapesJS Core | Probado en este repositorio. Resuelve lienzo, bloques, capas, arrastre, historial, texto enriquecido y estilos por dispositivo. Requiere mantener la conversión V1, el tema canónico y las restricciones del editor con cada actualización. |
| Puck | Evaluación documental. Configuración React por componentes y campos, composiciones anidadas y viewport propio. Cambiar el motor exigiría reconstruir la edición existente y decidir qué personalización ofrecer como props. [Documentación de Puck](https://puckeditor.com/docs/editor/overview) |
| Craft.js | Evaluación documental. Proporciona primitivas React de arrastre, composición y edición. El equipo tendría que construir y mantener los controles y la experiencia del workspace. [Documentación de Craft.js](https://craft.js.org/examples/landing) |

La prueba de concepto demostró creación, arrastre y edición, historial, reglas responsivas, guardado local, recuperación y una vista previa que usa el último borrador. Los 18 bloques insertables y seis widgets cubren el catálogo de la prueba local. La ruta pública puede evolucionar hacia el renderizador React sin incorporar GrapesJS. El coste recurrente se concentra en el adaptador de proyecto, el tema, los controles que deben respetar V1 y las pruebas de navegador.

## Arquitectura y hallazgos

| Severidad | Hallazgo y disposición |
| --- | --- |
| Bloqueante para publicar | La asociación de demostración y la validación de `restaurantId` comprueban identidad esperada. La autorización real, la validación en servidor, el control transaccional de revisiones y el contenido publicado quedan pendientes de backend. |
| Importante, corregido | El Selector Manager permitía producir clases y estados fuera del contrato. Su interfaz nativa queda desactivada. El Style Manager conserva las reglas por instancia y dispositivo. |
| Importante, corregido | Una galería aceptaba arrastres de bloques que V1 rechazaba. El lienzo ahora limita el arrastre al tipo imagen al crear o recuperar una galería. La política pertenece al código del editor y queda fuera del JSON. |
| Importante, corregido | GrapesJS podía escribir `window.onbeforeunload` mientras el workspace mantenía su propio listener. El workspace gestiona el aviso, incluso en editores sin restaurante asociado, y lo retira al desmontarse. |
| Importante, endurecido | La validación en memoria exige arreglos JSON con el prototipo estándar antes de serializarlos. Los JSON históricos válidos conservan su formato. |
| Deuda y Fase 3 | Algunos valores o marcas generados por el navegador y controles nativos quedan fuera de V1. El workspace tiene un ancho mínimo y desplazamiento horizontal en pantallas estrechas. Las pruebas de contenido responsivo no sustituyen la validación de ergonomía, gestos táctiles, accesibilidad y otros motores. ESLint 9 requiere una actualización separada. |

El grafo local de los módulos auditados es acíclico. `editor/`, `blocks/`, `registry/` y `hooks/` encapsulan GrapesJS y el ciclo de vida. `schemas/` y `types/` definen el contrato y la conversión pura. `services/` contiene el repositorio y el contexto de servidor. `preview/` recupera el borrador por repositorio, mientras `renderer/` consume el documento y el contexto recibidos, también en servidor. `theme/` conserva el tema compartido y `utils/` reúne proyecciones y formatos operativos. La validación al recuperar sucede antes de que el borrador llegue a `loadProjectData()`.

## Correspondencia de herramientas con V1

| Herramienta | Cobertura y límite |
| --- | --- |
| Style Manager y dispositivos | Tipografía, dimensiones, espaciado, color, bordes y distribución dentro de la gramática. Base, máximo 768 px y máximo 375 px. Ciertos valores libres o reglas huérfanas todavía pueden causar un error de validación con ruta de la propiedad. |
| Selector Manager | Selección por instancia. El tema y las clases del catálogo se conservan. Las pseudoclases y las reglas compartidas editables quedan fuera de V1. |
| Traits | Opciones editoriales de los widgets y texto alternativo de imagen. Los tipos, enumeraciones y longitudes se revisan al validar. El destino de reserva proviene del contexto operativo. |
| Capas, arrastre y duplicación | Anidamiento del catálogo, columnas fijas dentro de su grupo y galerías limitadas a imágenes. El duplicado obtiene IDs nuevos. La conversión comprueba estructuras inválidas y el historial conserva IDs de las operaciones. |
| Texto enriquecido | Texto plano pegado, negrita, cursiva, subrayado, tachado y saltos admitidos. La edición debe cerrarse antes de guardar. Las variantes de marcado nativo fuera del catálogo muestran un error. La normalización entre navegadores corresponde a Fase 3. |
| Recursos | El catálogo ofrece el recurso local. Los widgets consumen imágenes locales autorizadas de la proyección operativa. Los recursos de usuario siguen pendientes. |

La carga defensiva comprueba límites, claves, metadatos de páginas y frames, scripts, eventos, referencias y CSS. El renderizador compone React con texto y estilos validados. Los selectores se generan por instancia y por ID. Las reglas `contain: paint`, `isolation` y `overflow: clip` acotan el desbordamiento sin cambiar el ancho de la barra. La vista previa usa `cqw` para el ancho editorial en `vw`, mientras que `vh` responde al viewport externo. El lienzo incluye controles y vistas inertes de reserva que son deliberadamente distintas de la vista previa.

## Versionado y actualización

| Identificador | Alcance |
| --- | --- |
| `storageVersion: 1` | Sobre de persistencia que agrupa editable y normalizado. |
| `formatVersion: 1` | Forma y metadatos del proyecto editable. |
| `schemaVersion: 1` | Contrato del documento interpretado por el renderizador. |
| `editorVersion: "0.23.9"` | Procedencia del proyecto editable. |
| `restaurant-demo-v1` | Reglas canónicas del tema. Su orden es parte de la compatibilidad del editable. |
| `revision` | Revisión de contenido. Actualmente avanza por guardado local válido. |

Leer las versiones y el tema antes de inicializar el proyecto. Un campo editorial opcional con un default equivalente puede ser aditivo si los lectores antiguos y nuevos conservan significado. Cambiar la forma, la semántica, reglas base interpretadas o una capacidad que el lector anterior rechazaba requiere evaluar una nueva versión o una migración explícita. La restricción de arrastre de galería conserva el formato editable y la representación normalizada.

Antes de actualizar Core, validar los fixtures con el lector vigente y el candidato, comprobar recuperación real y reserialización, comparar normalizado y salida React, y repetir la regresión de anidamiento, texto, CSS, dispositivos, historial y destrucción. Conservar los bytes originales del proyecto y el resultado anterior si se migra. Derivar y validar la nueva salida en una operación reversible antes de activar el lector nuevo. Mantener el arreglo de limpieza de arrastre de 0.23.9 hasta reproducir y resolver su caso al evaluar una versión distinta. La compatibilidad se limita a los formatos y versiones comprobados.

Los tres fixtures de `tests/fixtures/page-builder/` se capturaron desde el editor real sobre el estado de la Fase 1.6.5, antes de las correcciones de esta auditoría. En Chrome, GrapesJS 0.23.9 serializó las hojas originales de la Fase 1.6.4 del commit `04bc80b` y produjo las mismas 35 reglas del fixture básico, con el mismo orden. Los casos de conversión sintética de las fases 1.6.3.A y B siguen en las pruebas originales. Esas fases usaban recarga en memoria y la evidencia disponible corresponde a sus modelos y pruebas. Para sumar un fixture, usar perfil aislado, guardar una composición representativa, confirmar ambos árboles y fijar fecha e identidad ficticias. Revisar los cambios como datos de prueba y conservar los archivos anteriores cuando fallen tras una actualización.

## Rendimiento local

Mediciones en Windows 11 Pro, AMD Ryzen 7 5700X, Node 24.19.0 y npm 11.17.0. `tests/benchmark-page-builder.mjs` hizo 10 calentamientos y 40 muestras por operación. Usa almacenamiento simulado en memoria para medir validación, conversión, serialización y lectura sin mezclar I/O de navegador. El render utiliza React DOM Server sin contexto operativo. Los tamaños son bytes UTF-8 del JSON compacto.

| Muestra | Editable / normalizado | Validar y convertir p50 / p95 | Actualizar borrador p50 / p95 | Leer borrador p50 / p95 | Render React p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Complejo capturado | 10 292 / 2 610 B | 1,66 / 2,44 ms | 3,92 / 5,79 ms | 1,91 / 2,82 ms | 3,57 / 4,54 ms |
| Sintético de 200 bloques | 255 676 / 242 625 B | 8,23 / 11,58 ms | 21,18 / 25,10 ms | 13,96 / 18,03 ms | 7,57 / 24,00 ms |

El caso sintético se acerca a los límites documentados de 200 bloques y 256 KiB por representación. Estas cifras sirven como referencia local. La medición de Chrome observa el tiempo desde solicitar la página hasta el primer control o contenido utilizable y cuenta el JS y CSS recibido según `encodedBodySize`. Incluye tres perfiles nuevos por ruta, sin limitación artificial de CPU o red. El rendimiento depende de la máquina y del estado de los servidores locales.

| Carga directa, Chrome 158.0.8127.38 | Desarrollo, mediana / JS y CSS | Producción local, mediana / JS y CSS |
| --- | ---: | ---: |
| Ficha Casa Oliva | 358 ms / 796 487 B | 182 ms / 139 636 B |
| Vista previa | 498 ms / 822 182 B | 230 ms / 153 458 B |
| Editor | 739 ms / 1 450 592 B | 471 ms / 472 596 B |

Los archivos identificados de GrapesJS se descargaron en el editor. La carga directa de la vista previa y de la ficha no los solicitó. La regresión ejercita la edición desde cero, validación, guardado, recarga, vista previa, reserva, segunda revisión, conflicto entre pestañas, cuota agotada, borrador inválido y corrupto. Comprueba una sola instancia visible del lienzo por visita y que el listener del workspace se retire al navegar. La comparación usa 1184, 769, 768, 600, 481, 480, 376 y 375 px e incluye dos documentos simultáneos con los mismos IDs de bloque. El entorno tenía Chrome. Firefox, WebKit y el gesto táctil físico quedan pendientes.

## Dependencias y licencia

El paquete instalado de GrapesJS Core declara BSD-3-Clause y se conserva su aviso íntegro. Incluir el aviso en los materiales de distribución del producto. El lockfile fija Backbone 1.4.1, Underscore 1.13.8, CodeMirror 5.63.0, codemirror-formatting 1.0.0 y @types/backbone 1.4.15 bajo GrapesJS. Next.js fija el SWC nativo de Windows 16.4.6 y el lockfile registra Sharp 0.35.5. Las actualizaciones de estas dependencias requieren revisar el lockfile, la licencia y la regresión del bundle. [Aviso BSD instalado](../licenses/grapesjs-core-0.23.9.txt) · [Notas de GrapesJS 0.23.9](https://github.com/GrapesJS/grapesjs/releases/tag/v0.23.9)

`npm audit --json --fetch-retries=1 --fetch-timeout=10000` respondió el 29 de noviembre de 2026 con **0 vulnerabilidades reportadas**. ESLint 9.39.5 está fuera de soporte desde el 6 de agosto de 2026. Verificar la compatibilidad de `eslint-config-next` y sus plugins antes de una actualización separada. [Soporte oficial de ESLint](https://eslint.org/version-support/)

## Requisitos propuestos para backend

Estos puntos son propuestas del frontend. Quedan por acordar con los responsables del contrato.

- Asociar usuarios a restaurantes y distinguir los permisos de editar, leer o guardar borradores y publicar. Exponer al público solo la revisión publicada. Resolver el restaurante y el slug en servidor.
- Asignar identidad estable, marcas de tiempo del servidor y revisión de contenido. Acordar concurrencia optimista con revisión esperada, conflicto explícito y consistencia transaccional del editable y su derivación.
- Validar estructura, identidad, estilos, recursos y tamaños en servidor. Derivar el normalizado en un entorno confiable, con reglas equivalentes y fixtures compartidos para verificar paridad a través de lenguajes.
- Definir versiones, conservación del original, rollback y migraciones. Separar el registro de borrador de la revisión publicada y conservar el historial que requiera el producto.
- Definir almacenamiento y autorización de imágenes, tipos y cuotas, resolución de slugs, caché de las fichas e invalidación al publicar.

## Cierre y siguiente paso

Cerrar la Fase 1.6 como prueba de concepto de desarrollo. En Fase 2, acordar con backend los contratos de identidad, borrador y publicación y su validación. En Fase 3, priorizar los controles de estilos que producen errores V1, edición enriquecida y accesibilidad, revisión táctil física, Firefox y WebKit, y la reevaluación del arreglo de arrastre cuando se considere una actualización del motor.
