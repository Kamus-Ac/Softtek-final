# Zomak AI · PB-06.1

`POST /api/restaurants/{rid}/page/ai/proposals` requiere una sesión de Gestión con permiso `MANAGE` sobre el restaurante. FastAPI cierra la sesión de solo lectura antes de llamar al proveedor.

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
- Declara cada widget existente en `widgets` mediante `elementId`, `type` y `options` del catálogo PB-05. Su destino en HTML es una `section` vacía con ese ID y la clase `builder-restaurant-widget`.
- La respuesta contiene `scope`, `html`, `css`, `summary` y `widgets` con el mismo contrato para **solo los widgets nuevos**. En alcance de componente conserva la etiqueta y el ID de la raíz, con CSS limitado a ese ID. El editor combina el fragmento con el resto de la página y registra los widgets nuevos al confirmar la aplicación. La respuesta solo genera una propuesta.
- El proveedor recibe la ficha editorial pública, la estructura del HTML, el CSS proyectado y la instrucción. Los textos existentes y las URLs del borrador se sustituyen por referencias y se recuperan localmente. Se excluyen atributos de formularios, comentarios y recursos de CSS. Evita incluir datos privados en la instrucción o preferencias. La detección de datos sensibles y de afirmaciones operativas textuales es parcial y las propuestas requieren revisión.

Configura `GEMINI_API_KEY` en el entorno de FastAPI o en `services/.env`. Los valores predeterminados están en `services/.env.example`. `GEMINI_TIMEOUT_SECONDS` cubre toda la generación y `GEMINI_ATTEMPT_TIMEOUT_SECONDS` cada llamada. `GEMINI_MAX_RETRIES` limita los reintentos transitorios del modelo principal y el secundario se intenta una sola vez dentro del tiempo restante. Las cuotas locales de `ZOMAK_AI_*` son por usuario y restaurante, con un límite concurrente por proceso.

`422` indica entrada rechazada o contenido bloqueado, `429` un límite local o cuota del proveedor, `502` una salida inválida, `503` un proveedor indisponible y `504` tiempo agotado. Los registros se limitan a modelo, estado, duración y conteos de tokens.

Prueba automatizada sin cuota: `uv run --project services pytest services/tests/test_zomak_ai.py` y `node --test tests/zomak-ai-widget-catalog.test.js`.
