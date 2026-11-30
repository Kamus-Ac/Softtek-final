# Fixtures de compatibilidad de Page Builder

Los tres borradores se capturaron en Chrome desde el editor real de la Fase 1.6.5 con GrapesJS 0.23.9, antes de restringir Selector Manager y galerías. Para publicar las muestras de prueba se fijaron la fecha y el ID del documento en las dos representaciones. Los IDs de bloque, IDs internos, estilos y opciones son los de la captura. Casa Oliva es la identidad ficticia que reconoce la demostración.

| Archivo | Contenido |
| --- | --- |
| `basico.json` | Portada, encabezados, texto, imagen local y menú. |
| `complejo.json` | Secciones, contenedores anidados, dos y tres columnas, galería y texto enriquecido. Color personalizado en escritorio, tableta y móvil. |
| `widgets.json` | Los seis widgets, menú en cuadrícula con título editorial, horario compacto, reserva alineada a la derecha y estilo personalizado. |

Para incorporar un caso, usa un contexto de navegador aislado, edita una composición representativa y guarda el borrador. Exporta el JSON local completo. Conserva la salida normalizada y el editable juntos, revisa que solo contengan contenido ficticio y opciones editoriales, y fija identidad y fechas de prueba. Añade aserciones sobre la característica que demuestra el caso. Un fallo de compatibilidad se investiga antes de cambiar un resultado esperado.
