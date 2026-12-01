# Cambios de contratos

## Integración beta — 2026-12-01

- Contrato aditivo de dispositivos y eventos SAM en `beta/contracts/openapi.yaml`
  y `beta/contracts/vision-ingest.schema.json`.
- No altera las rutas finales `/api/v1` ni requiere cambios en las apps.
- La beta usa IDs cortos y sesiones; el adaptador hace explícita esa frontera.
- API/PWA beta reciben aperturas y cierres desde el analizador existente con
  credencial por restaurante, deduplicación persistente y eventos ordenados.
- Continúa pendiente unificar la API completa y conectar la web Next.js a datos reales.

## 0.1.0 — 2026-11-27

- Contrato inicial REST: autenticación de personal, restaurantes, usuarios,
  mesas, zonas, productos, menú, pedidos, reservas, directorio, reportes y visión.
- Esquemas de eventos de atención, mesas, pedidos y reservas; protocolo WebSocket.
- Aislamiento por restaurante, roles, formato de errores, privacidad de reservas,
  concurrencia e idempotencia de reservas públicas.
- Generador reproducible, ejemplos y validación automática.
- Ramas de video y BD parten de esta entrega; integración a main por Antigravity.

### Decisiones para consumidores

- PWA: mostrar `unattended` encima del estado operativo de la mesa.
- Web pública: consultar disponibilidad por horario y personas; la API asigna mesa.
- Reservas de invitado: guardar el token de gestión como secreto; UUID no autoriza acceso.
- Tiempo real: pedir ticket efímero y resincronizar por REST al reconectar.
- Cuentas de cliente y correo Resend quedan para integraciones posteriores.

## Propuestas pendientes

Sin propuestas. Añadir aquí solicitante, caso de uso, ruta/evento propuesto,
impacto y estado. Manuel revisa antes de cambiar los contratos.
