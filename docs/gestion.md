# Proyecto gestión

**Raíz:** apps/gestion. React, Next App Router y TypeScript estricto, siguiendo la organización de feat/publica-discovery.

Desde esta carpeta:

    npm ci
    npm run dev

Abre http://127.0.0.1:5174. El backend Python debe estar activo en 3150; no hace falta iniciar la web pública para desarrollar mesas, pedidos o cocina. Copia .env.example a .env.local solo si necesitas cambiar las direcciones públicas.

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

El salón 3D tiene una mejora independiente: mobiliario con volumen, sillas, figuras sentadas según comensales declarados, piso procedural, sombras estáticas y etiquetas que evitan superponerse. Reutiliza coordenadas/rotación del plano existente, sin modificar SQL ni inferir paredes desde cámara. El borde solo delimita el área configurada. Las sillas y figuras son esquemáticas (máximo ocho por mesa); los valores completos o desconocidos se consultan en el detalle accesible. La geometría repetida se agrupa con instancias y el visor solo dibuja al cambiar, sin animación automática. No se incorporaron modelos ni texturas externos.

Para ver estos cambios en una simulación ya abierta, detener solo ese arranque y volver a ejecutar `npm run simulation` desde la raíz, en la terminal con el intérprete Python permitido si aplica. No usar `--fresh` si se quieren conservar los ejercicios. Se recompilan ambas apps y se mantiene la base habitual de simulación.

## Mesas y plano

Para practicar con datos ficticios sin alterar tu base habitual, consulta [simulación precargada](simulacion-gestion.md). El comando npm run simulation abre un entorno independiente con plano, pedidos, reservas, equipo y página digital.

El frontend queda en src/features/floor y su backend en services/src/restaurant_backend/modules/floor. Consulta [contrato y límites del módulo](arquitectura/mesas-plano.md) antes de modificar sus rutas o persistencia; no requiere crear otro servidor ni otra base.

1. En Mesas, entra como gerente y pulsa Editar distribución. Crea un área con medidas en metros y coloca las mesas del catálogo mediante coordenadas, tamaño, forma y rotación. Guardar el plano no ocupa ni libera mesas; cambiar capacidad es una operación separada del catálogo.
2. Abre Mostrar plano 2D; cambia entre Vista 2D y Vista 3D. Comparten el mismo plano SQL. En 3D puedes girar arrastrando, mover/acercar con dos dedos o usar los botones. El selector Globo informativo muestra el detalle de una mesa sin cubrir las demás con globos.
3. Pulsa una mesa o usa su tarjeta con teclado para consultar visita y pedidos. Los contadores parten de fechas del servidor; una mesa antigua sin fecha muestra Sin fecha. El número declarado de comensales puede ser desconocido o cero y nunca se deduce de la capacidad.
4. En la ficha, registra limpieza/bloqueo con motivo cuando la mesa está libre. Gerente/admin puede asignar un mesero activo del restaurante. Las mesas no listas se excluyen de nuevas asignaciones públicas y de ocupación/pedidos; cambiar el plano no modifica estos estados.

Las figuras 3D son esquemáticas (máximo ocho por mesa), no personas detectadas. El conteo completo sigue visible en el globo/ficha. No existe reconstrucción automática desde cámara en esta fase. La lista permanece disponible sin WebGL; sin conexión se permite consulta, no nuevas escrituras. Si se pierde el contexto gráfico, oculta y vuelve a abrir el plano para reintentarlo.

El guardado de distribución/controles valida una revisión; un conflicto 409 requiere recargar/revisar, no sobrescribe silenciosamente. Las pruebas de este recorrido están en tests/gestion-floor.spec.js y services/tests/test_floor_*.py.

## Pruebas sin interferir con desarrollo

Desde la raíz, npm run test:e2e compila ambas apps en .next-e2e, usa puertos 13150/15174/15175 y una base temporal. El arranque normal sigue usando .next y 3150/5174/5175. No es necesario recompilar la app normal después de cada E2E; no ejecutar dos pruebas E2E a la vez usando los mismos puertos/directorios. Instalar dependencias todavía requiere detener los servidores que usan esos archivos en Windows.

En esta máquina la política de Windows bloquea el lanzador Python de services/.venv. Se ejecutaron las mismas suites de npm test seleccionando un intérprete 3.12 permitido y agregando las dependencias del venv y services/src a PYTHONPATH; no se deshabilitó la política del equipo. Esta excepción local no cambia el entorno Python estándar del proyecto.
