# Servicio de visión — beta

La beta valida la integración con la API recorriendo los 25 fotogramas de `simulacion.1/simulacion/` y generando un resumen de prueba. No afirma que haya ejecutado inferencia real.

La siguiente iteración instalará Python, Grounding DINO y SAM 2, descargará pesos versionados fuera de Git y sustituirá el adaptador de demostración por inferencia real. La salida mantendrá el esquema de `contracts/events.schema.json`, por lo que la PWA y la API no tendrán que cambiar.

Actualización 2026-12-01: el analizador SAM 2 anotado existe en
[`../../../services/vision/`](../../../services/vision/) y ahora tiene un puente
de eventos con token de dispositivo, cola y recibos persistentes hacia esta API.
Usa `beta/contracts/vision-ingest.schema.json`; el adaptador demo de esta carpeta
conserva su esquema anterior. La guía de Python explica las dependencias y límites.
No se ha incorporado Grounding DINO ni captura en vivo automática.

Con la API iniciada:

```powershell
npm run demo
```
