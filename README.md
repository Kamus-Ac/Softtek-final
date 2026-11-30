# Softtek final

El plan compartido está en [Plan.md](Plan.md) y los contratos del equipo en [contracts/](contracts/).

## Beta funcional del restaurante

La carpeta [beta/](beta/) incorpora la beta 0.2 desde `bdiazsofttek-oss/Softtek-final`, commit `b832a1eef09dbdc51a334a4cc00cbefc05114558`. Se mantiene aislada para conservar los contratos y el trabajo existente del equipo. Sus contratos locales están en `beta/contracts/`; la unificación con los contratos compartidos sigue pendiente.

Requiere Node.js 24 o superior. Desde la raíz:

```powershell
cd beta
npm run setup
npm start
```

- Gestión: http://127.0.0.1:5174
- Directorio y reservas: http://127.0.0.1:5175
- Acceso de gerente: `admin@demo.local` / `demo1234`

Incluye configuración por restaurante, mesas, menú, equipo, pedidos, cocina, reservas, cuentas de cliente, editor GrapesJS, publicación, alertas y reportes. Visión, correo y cobro tienen modos demo explícitos. La API usa Node/SQLite como puente hacia la arquitectura final.

El recorrido completo, otros accesos y límites están en [beta/BETA.md](beta/BETA.md). Las instrucciones y referencias al POS anterior dentro de la documentación importada corresponden al repositorio de origen; no se ha incorporado su historial ni se han eliminado archivos de este repositorio.

## Pruebas

Desde `beta/`:

```powershell
npm test
npm run build
```

Para los recorridos de navegador se requiere Microsoft Edge, los puertos 3150/5174/5175 libres y las dependencias de prueba: `npm ci` y `npm run test:e2e`. Las pruebas usan una base en memoria.
