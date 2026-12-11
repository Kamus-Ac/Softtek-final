# Zomak AI

`POST /api/restaurants/{rid}/page/ai/proposals` admite sesiones de `platform_admin`, `owner` y `gerente`. El propietario y el gerente solo pueden generar para su restaurante. La sesión de base de datos se cierra antes de contactar a Gemini. La API REST se invoca con HTTPX asíncrono y una salida JSON estructurada. Una propuesta válida en el primer intento consume una llamada. La recuperación es opcional y puede consumir una segunda llamada.

## Free Tier y configuración

Los modelos predeterminados son `gemini-3.5-flash-lite` para el primer intento y `gemini-3.1-flash-lite` como respaldo: se usa para recuperar una propuesta inválida y también cuando el principal responde saturado (5xx), sin cuota (429) o no disponible (404). Si el respaldo entrega una propuesta que no pasa la validación, se le pide corregirla una vez; para widgets faltantes, la instrucción lista las secciones exactas que debe conservar. En el peor caso una generación consume tres intentos del límite interno. Google publica entrada y salida gratuitas para ambos en la modalidad estándar de Free Tier. El código no deduce el nivel de facturación a partir de una clave. Verifica el proyecto, ambos modelos y los límites activos en Google AI Studio antes de habilitar la integración. Las cuotas de Google dependen del proyecto, el modelo y su nivel de uso. [Modelo principal](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing) · [Modelo secundario](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite#pricing) · [Límites](https://aistudio.google.com/docs/rate-limits) · [Facturación](https://aistudio.google.com/docs/billing) · [Claves](https://aistudio.google.com/docs/api-key). Consulta del 6 de diciembre de 2026.

| Variable del backend | Predeterminado | Comportamiento |
| --- | --- | --- |
| `ZOMAK_AI_ENABLED` | `false` | Activa las propuestas con `true` y una clave configurada. |
| `GEMINI_API_KEY` | Vacía | Secreto del proyecto Free Tier. El backend lo usa solo en el encabezado `x-goog-api-key`. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Modelo del primer intento. Acepta ambos modelos de la tabla de precios. |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.1-flash-lite` | Modelo del segundo intento. Vacío o igual al principal desactiva la recuperación. |
| `GEMINI_MAX_RETRIES` | `1` | `0` desactiva la recuperación y `1` permite una sola llamada al secundario. El valor heredado `2` se limita a `1`. |
| `GEMINI_TIMEOUT_SECONDS` | `60` | Plazo compartido de la generación. Los valores heredados superiores a 60 y hasta 300 se limitan a 60. |
| `GEMINI_MAX_OUTPUT_TOKENS` | `8192` | Máximo de tokens solicitado al proveedor. |
| `ZOMAK_AI_MAX_INPUT_CHARS` | `120000` | Límite en caracteres del contexto editorial recibido. Se acota también el contexto proyectado, que añade el catálogo fijo de widgets. |
| `ZOMAK_AI_MAX_OUTPUT_CHARS` | `80000` | Límite local de la respuesta JSON y del fragmento materializado. |
| `ZOMAK_AI_REQUESTS_PER_WINDOW` | `5` | Intentos por usuario y, por separado, por restaurante. |
| `ZOMAK_AI_RATE_WINDOW_SECONDS` | `60` | Ventana móvil por usuario y por restaurante. |
| `ZOMAK_AI_GLOBAL_REQUESTS_PER_MINUTE` | `5` | Intentos en los últimos 60 segundos para todo el proceso. |
| `ZOMAK_AI_GLOBAL_REQUESTS_PER_DAY` | `20` | Intentos en las últimas 24 horas para todo el proceso. |
| `ZOMAK_AI_MAX_CONCURRENT` | `1` | Generaciones en curso. Una generación conserva su cupo hasta que termina, incluso si usa el segundo intento. |

`GEMINI_ATTEMPT_TIMEOUT_SECONDS` continúa sin efecto. A diferencia de `bd6030a`, el principal nunca se repite y el secundario se usa solo para recuperar una respuesta. Cada llamada reserva su propia unidad antes de contactar al proveedor, incluso si falla. Si ya se alcanzó un límite, el segundo intento devuelve `429` y `Retry-After` sin consumir otra unidad. Los contadores viven en la memoria de un solo proceso y se reinician con él. La ventana móvil de 24 horas puede diferir del reinicio diario de Google. La barrera económica sigue siendo un proyecto Free Tier dedicado con la facturación de pago desactivada.

### Bloque para la siguiente prueba local

Cuando se autorice la prueba, conserva la clave existente en `services/.env` y actualiza las entradas de este bloque.

```dotenv
ZOMAK_AI_ENABLED=true
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite
GEMINI_MAX_RETRIES=1
GEMINI_TIMEOUT_SECONDS=60
GEMINI_MAX_OUTPUT_TOKENS=8192
ZOMAK_AI_MAX_INPUT_CHARS=120000
ZOMAK_AI_MAX_OUTPUT_CHARS=80000
ZOMAK_AI_REQUESTS_PER_WINDOW=5
ZOMAK_AI_RATE_WINDOW_SECONDS=60
ZOMAK_AI_GLOBAL_REQUESTS_PER_MINUTE=5
ZOMAK_AI_GLOBAL_REQUESTS_PER_DAY=20
ZOMAK_AI_MAX_CONCURRENT=1
```

## Activar y probar manualmente

1. Con autorización para probar una llamada real, abre **Projects** en Google AI Studio. Elige un proyecto dedicado y confirma **Free Tier** en la columna de facturación. Comprueba en **Rate limits** que tu proyecto tiene capacidad para el modelo. Mantén desactivada la facturación. Si el proyecto o el modelo carecen de acceso gratuito, deja `ZOMAK_AI_ENABLED=false`. [Proyectos y facturación](https://aistudio.google.com/docs/billing) · [Límites activos](https://aistudio.google.com/rate-limit).
2. En **API Keys**, crea una clave de autorización para ese proyecto. Consérvala en el gestor de secretos del equipo. Inyéctala solo en el proceso FastAPI mediante `GEMINI_API_KEY`. Las variables `NEXT_PUBLIC_*` son visibles en el navegador. [Creación y restricciones de claves](https://aistudio.google.com/docs/api-key).
3. Abre una sesión de PowerShell separada desde `services/` con la base de demostración configurada. Introduce la clave sin eco y arranca FastAPI.

   ```powershell
   $key = Read-Host 'Clave Gemini del proyecto Free Tier' -AsSecureString
   $env:GEMINI_API_KEY = [System.Net.NetworkCredential]::new('', $key).Password
   Remove-Variable key
   $env:ZOMAK_AI_ENABLED = 'true'
   $env:GEMINI_MODEL = 'gemini-3.5-flash-lite'
   try {
       uv run --locked --no-sync python -m restaurant_backend.cli serve
   } finally {
       Remove-Item Env:GEMINI_API_KEY, Env:ZOMAK_AI_ENABLED, Env:GEMINI_MODEL
   }
   ```

4. En Gestión, abre **Página digital → Zomak AI** en un restaurante ficticio y solicita una propuesta con «Crea una página elegante para mi restaurante». Comprueba la vista previa, verifica que el borrador permanece intacto hasta aplicar y revisa en la consola las líneas con el mismo `request_id`. Puede haber un segundo intento, por lo que esta prueba admite hasta dos llamadas. Publicar sigue siendo manual. Para desactivar, arranca con `ZOMAK_AI_ENABLED=false` y retira la clave de ese entorno. Comprueba `/health`, `/ready` y el editor manual.
5. Para rotar, crea otra clave en el mismo proyecto gratuito, actualiza el secreto del backend y verifica con una sola propuesta ficticia autorizada. Revoca la clave anterior en **API Keys**. Si hay indicios de exposición, desactiva la IA y revoca de inmediato la clave expuesta. [Gestión y revocación de claves](https://aistudio.google.com/docs/api-key).

## Datos y contrato

```json
{
  "scope": "component",
  "instruction": "Mejora la jerarquía visual de la portada",
  "html": "<header id=\"portada\"><h1>Bienvenidos</h1></header>",
  "css": "#portada { padding: 24px; }",
  "component": { "id": "portada", "type": "default" },
  "preferences": { "device": "mobile", "style": "Editorial cálido" },
  "widgets": []
}
```

- Envía el fragmento completo y el CSS actuales de la sesión, con los cambios sin guardar. Usa `scope: "page"` y omite `component` para rediseñar la página completa. `device` admite `desktop`, `tablet` y `mobile`.
- Prueba «Haz una página elegante para mi restaurante» con el borrador demo. La propuesta debe organizar una portada y secciones con funciones claras que se adapten al móvil. Después de aplicarla, prueba «Dale color, con tonalidades del rojo vino». El cambio debe conservar la estructura, el contenido y los widgets de la página.
- Gestión declara cada widget existente en `widgets` mediante `elementId`, `type` y `options` del catálogo PB-05. En HTML corresponde a una `section` vacía con ese ID y la clase `builder-restaurant-widget`. Un rediseño completo conserva todos esos contenedores. Una edición de componente conserva los de la selección y deja el resto del documento al editor. Los widgets se eliminan desde el lienzo.
- Gemini entrega `scope`, `html`, `css` y `summary`. Para cada widget nuevo declara una sola sección vacía, por ejemplo `<section data-zomak-widget="restaurant-reservation"></section>`, dentro de un contenedor de flujo. FastAPI sustituye el atributo por la clase canónica, asigna un ID libre si falta y completa las opciones con los valores del catálogo. Un ID explícito debe ser nuevo, válido y único. Las nuevas disponibilidades conservan vacías fecha, hora y personas. Se comprueba localmente el máximo de 24 widgets en el documento, incluso al editar solo una parte.
- La API devuelve `scope`, `html`, `css`, `summary` y el manifiesto `widgets` de **solo los widgets nuevos**. En alcance de componente conserva la etiqueta y el ID de la raíz, con CSS limitado a ese ID. El editor combina el fragmento con el resto de la página, conserva las opciones de los widgets existentes y registra los nuevos al confirmar la aplicación.
- El proveedor recibe nombre, ciudad y tipo de cocina del restaurante autorizado, junto con instrucción, preferencias, estructura HTML, CSS proyectado, selección y los tipos e IDs de widgets existentes. Las opciones de esos widgets permanecen en Gestión. No se consultan reservas, clientes, correo, ventas ni visión para construir el prompt. Tampoco se envían `projectData`, la descripción libre del restaurante, los cuerpos de formulario, los comentarios ni el texto o las URL originales del borrador. El texto y los enlaces permitidos se recuperan localmente mediante marcadores.
- Google puede usar el contenido del Free Tier para mejorar sus productos. El filtro detecta patrones reconocibles en texto libre y metadatos, pero nombres, texto confidencial sin un patrón y datos ofuscados pueden pasar. Usa exclusivamente datos públicos o ficticios durante la demostración y revisa el contenido que vas a aplicar o publicar. [Precios y tratamiento de datos](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) · [Términos de Gemini](https://aistudio.google.com/docs/terms).
- Las propuestas deben cumplir el esquema, conservar el ámbito de edición y declarar sus widgets. El servidor rechaza etiquetas y atributos fuera de la lista permitida, manejadores de eventos, protocolos peligrosos, recursos nuevos y CSS con importaciones u otras referencias externas. El editor vuelve a validar antes de ofrecer **Aplicar** y la publicación conserva su propio saneamiento.

## Fallos y pruebas

`401` y `403` corresponden a sesión o permisos. `413` y `422` señalan contexto demasiado grande, entrada inválida o contenido bloqueado. `429` distingue el límite interno, la concurrencia y la cuota de Gemini mediante el campo `code`, con `Retry-After`. Las salidas incompletas o incompatibles devuelven `502` si la recuperación está desactivada o también falla. La IA deshabilitada, la clave ausente o inválida, el modelo no disponible y los fallos transitorios devuelven `503`. El agotamiento del plazo compartido devuelve `504`.

Se recuperan salidas vacías, `MAX_TOKENS`, errores de estructura externa y propuestas que incumplen formato, extensión, esquema, estructura, ámbito, identidad, widgets o marcadores. El secundario recibe el contexto original filtrado y, cuando corresponde, una instrucción fija relacionada con la causa. No recibe la respuesta rechazada. La recuperación se omite ante fallos de autenticación, autorización, cuota, tiempo, bloqueos, contenido inseguro, datos sensibles y saneamiento fallido. El borrador sigue requiriendo aplicación y publicación manuales.

### Diagnóstico seguro

El backend registra en nivel `INFO` líneas `zomak_ai` con JSON, correlacionadas con `X-Request-ID`. Cada línea contiene modelo, intento, etapa, estado, `reason`, `subreason` cuando aplica, `finishReason`, duración y uso de tokens. Un `attempt: 2` con `status: "skipped"` indica que la cuota impidió la segunda llamada. Los cuerpos, encabezados y excepciones completas quedan fuera del diagnóstico.

```text
zomak_ai {"request_id":"demo","model":"gemini-3.5-flash-lite","attempt":1,"status":"invalid_proposal","stage":"proposal_validation","reason":"incompatible_widgets","subreason":"widget_missing_declaration","finishReason":"STOP","duration_ms":250,"input_tokens":320,"output_tokens":100,"total_tokens":420,"thoughtsTokenCount":null}
```

Los motivos para la respuesta externa incluyen `invalid_response`, `unexpected_finish` y `empty_response`. Para la validación se usan `invalid_json`, `invalid_schema`, `length_exceeded`, `invalid_html`, `invalid_css`, `unsafe_content`, `scope_mismatch`, `element_identity`, `incompatible_widgets`, `unknown_marker`, `sanitization_failed` y `sensitive_data`. Un motivo de finalización desconocido se registra como `UNKNOWN`.

Para widgets, `subreason` distingue un contenedor existente omitido, una sección nueva sin declaración, un manifiesto JSON inesperado, un tipo desconocido, un ID en conflicto o duplicado, un contenedor incorrecto, la sustitución de un widget existente, un marcador reservado para publicación o el exceso del límite local. Los códigos correspondientes están en `modules/zomak_ai/diagnostics.py`.

En HTML y CSS se distingue entre etiquetas y atributos fuera del contrato, scripts, eventos, protocolos prohibidos, recursos externos, rutas nuevas sin autorización, construcciones CSS activas y caracteres de control. Un elemento semántico ajeno a la lista de publicación, como `aside`, puede causar `invalid_html` y admitir recuperación. Un enlace HTTP nuevo también puede ser sintácticamente válido, pero el contrato de IA solo admite enlaces nuevos a anclas y conserva URL existentes mediante marcadores. Los bloqueos de código activo, protocolos inseguros y recursos externos siguen impidiendo el reintento.

Desde la raíz, ejecuta `uv run --directory services --locked --no-sync pytest -q tests/test_zomak_ai.py`, `node --test tests/zomak-ai-widget-catalog.test.js` y `npm run test:e2e`. Las pruebas utilizan un proveedor simulado o transporte HTTP simulado. Para PostgreSQL, usa la [base de integración aislada](services.md#pruebas-de-integración-con-postgresql).
