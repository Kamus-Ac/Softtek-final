import { randomBytes, randomUUID } from 'node:crypto';
import { digest, fail, now, text, transaction } from './platform-db.js';
import { table, tables, restaurant, queryAll } from './operations.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function listDevices(db, rid) {
  return queryAll(db, 'SELECT id, restaurant_id AS restaurantId, name, active, created_at AS createdAt FROM vision_devices WHERE restaurant_id = ? ORDER BY created_at, id', rid);
}

export function registerDevice(db, rid, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => k !== 'name')) fail('Registro de dispositivo inválido');
  const name = text(input.name, 'Nombre', 100);
  const token = randomBytes(32).toString('hex');
  const id = randomUUID();
  db.prepare('INSERT INTO vision_devices (id, restaurant_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(id, rid, name, digest(token), now());
  return { ...listDevices(db, rid).find(d => d.id === id), token };
}

export function revokeDevice(db, rid, id) {
  if (!listDevices(db, rid).some(d => d.id === id)) fail('Dispositivo no encontrado', 404);
  db.prepare('UPDATE vision_devices SET active = 0 WHERE restaurant_id = ? AND id = ?').run(rid, id);
  return { ok: true };
}

export function authenticateDevice(db, rid, authorization) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(String(authorization || ''));
  if (!match) fail('Credencial de dispositivo inválida', 401);
  const device = db.prepare('SELECT id, restaurant_id AS restaurantId FROM vision_devices WHERE token_hash = ? AND active = 1').get(digest(match[1]));
  if (!device) fail('Credencial de dispositivo inválida', 401);
  if (device.restaurantId !== rid) fail('Dispositivo fuera de su restaurante', 403);
  if (!restaurant(db, rid).active) fail('Restaurante inactivo', 403);
  return device;
}

export function deviceConfig(db, rid) {
  const { thresholdSeconds } = restaurant(db, rid);
  return { restaurantId: rid, thresholdSeconds,
    tables: tables(db, rid).map(({ id, label, status }) => ({ id, label, status })),
    zones: queryAll(db, 'SELECT z.table_id AS tableId, z.points_json AS points FROM zones z JOIN restaurant_tables t ON t.id = z.table_id AND t.restaurant_id = z.restaurant_id WHERE z.restaurant_id = ? AND t.active = 1', rid)
      .map(z => ({ ...z, points: JSON.parse(z.points) })) };
}

function exactObject(value, keys, required = keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(k => !keys.includes(k)) || required.some(k => !Object.hasOwn(value, k))) fail('Evento de visión inválido');
}

export function validateTrackedEvent(input) {
  exactObject(input, ['eventId', 'analysisId', 'tableId', 'eventType', 'occurredAt', 'source', 'payload']);
  if (!uuid.test(input.eventId) || !uuid.test(input.analysisId)) fail('ID de evento o análisis inválido');
  text(input.tableId, 'Mesa');
  if (!['table_unattended', 'table_attended'].includes(input.eventType) || input.source !== 'sam2-annotated-video') fail('Tipo o fuente de visión inválido');
  if (typeof input.occurredAt !== 'string' || !timestamp.test(input.occurredAt) || !Number.isFinite(Date.parse(input.occurredAt))) fail('Fecha del evento inválida');
  const datePart = input.occurredAt.slice(0, 10);
  if (new Date(datePart + 'T00:00:00Z').toISOString().slice(0, 10) !== datePart ||
      Number(input.occurredAt.slice(11, 13)) > 23 || Number(input.occurredAt.slice(14, 16)) > 59 ||
      Number(input.occurredAt.slice(17, 19)) > 59) fail('Fecha del evento inválida');
  if (Date.parse(input.occurredAt) > Date.now() + 300000) fail('El evento está en el futuro');
  exactObject(input.payload, ['inference', 'frameIndex', 'secondsSinceService', 'reason'], ['inference', 'frameIndex', 'secondsSinceService']);
  const p = input.payload;
  if (p.inference !== true || !Number.isInteger(p.frameIndex) || p.frameIndex < 0 || p.frameIndex > 1000000000 ||
      typeof p.secondsSinceService !== 'number' || !Number.isFinite(p.secondsSinceService) || p.secondsSinceService < 0 || p.secondsSinceService > 86400) fail('Observación de visión inválida');
  if (input.eventType === 'table_attended' ? !['waiter_present', 'table_empty'].includes(p.reason) : Object.hasOwn(p, 'reason')) fail('Motivo de cierre inválido');
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}

export function ingestTrackedEvent(db, rid, device, input) {
  validateTrackedEvent(input);
  const fingerprint = digest(canonical(input));
  return transaction(db, () => {
    const receipt = db.prepare('SELECT * FROM vision_receipts WHERE restaurant_id = ? AND event_id = ?').get(rid, input.eventId);
    if (receipt) {
      if (receipt.device_id !== device.id || receipt.fingerprint !== fingerprint) fail('ID de evento reutilizado con distinto contenido o dispositivo', 409);
      return { ...JSON.parse(receipt.response_json), duplicate: true };
    }
    const t = table(db, rid, input.tableId);
    const occurredAt = new Date(input.occurredAt).toISOString();
    const state = db.prepare('SELECT * FROM vision_tracking WHERE restaurant_id = ? AND table_id = ?').get(rid, t.id);
    let reason = 'applied';
    // Un evento atrasado jamás puede reabrir una alerta ya resuelta.
    if ((state && occurredAt <= state.occurred_at) ||
        (t.occupiedAt && occurredAt <= t.occupiedAt) ||
        (t.lastServiceAt && occurredAt <= t.lastServiceAt)) reason = 'stale';
    const receivedAt = now();
    if (reason === 'applied' && input.eventType === 'table_unattended') {
      if (t.status === 'free') fail('Ocupa la mesa desde Gestión antes de enviar una alerta', 409);
      if (input.payload.secondsSinceService < restaurant(db, rid).thresholdSeconds) fail('La espera no alcanza el umbral del restaurante');
      // No sustituir una alerta abierta por otra ejecución o por los botones demo.
      const active = db.prepare("SELECT id FROM vision_events WHERE restaurant_id = ? AND table_id = ? AND event_type = 'table_unattended' AND acknowledged_at IS NULL").get(rid, t.id);
      if (active) fail('La mesa ya tiene una alerta activa; resuélvela antes de iniciar otro análisis', 409);
      const severity = input.payload.secondsSinceService >= restaurant(db, rid).thresholdSeconds * 2 ? 'critical' : 'warning';
      db.prepare('INSERT INTO vision_events (id, restaurant_id, table_id, event_type, severity, source, payload_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(input.eventId, rid, t.id, input.eventType, severity, input.source, JSON.stringify({ ...input.payload, analysisId: input.analysisId }), occurredAt);
      // La beta tiene un solo campo de estado; conservarlo para restaurarlo al cerrar.
      db.prepare("UPDATE restaurant_tables SET status = 'waiting' WHERE restaurant_id = ? AND id = ?").run(rid, t.id);
      db.prepare('INSERT INTO vision_tracking VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(restaurant_id, table_id) DO UPDATE SET occurred_at = excluded.occurred_at, analysis_id = excluded.analysis_id, device_id = excluded.device_id, alert_id = excluded.alert_id, previous_status = excluded.previous_status')
        .run(rid, t.id, occurredAt, input.analysisId, device.id, input.eventId, t.status === 'waiting' ? 'occupied' : t.status);
    } else if (reason === 'applied') {
      if (!state?.alert_id || state.analysis_id !== input.analysisId || state.device_id !== device.id) {
        reason = 'no_matching_alert';
        if (!state?.alert_id) {
          // El cierre puede llegar antes que la apertura: conservar el watermark.
          db.prepare('INSERT INTO vision_tracking VALUES (?, ?, ?, ?, ?, NULL, NULL) ON CONFLICT(restaurant_id, table_id) DO UPDATE SET occurred_at = excluded.occurred_at, analysis_id = excluded.analysis_id, device_id = excluded.device_id')
            .run(rid, t.id, occurredAt, input.analysisId, device.id);
        }
      } else {
        const alert = db.prepare('SELECT acknowledged_at FROM vision_events WHERE id = ? AND restaurant_id = ?').get(state.alert_id, rid);
        // Una acción manual posterior (pedido, cobro, reconocimiento) tiene prioridad.
        if (!alert || alert.acknowledged_at) reason = 'operational_change';
        else {
          db.prepare('UPDATE vision_events SET acknowledged_at = ? WHERE id = ? AND restaurant_id = ?').run(receivedAt, state.alert_id, rid);
          db.prepare("UPDATE restaurant_tables SET status = CASE WHEN status = 'waiting' THEN ? ELSE status END WHERE restaurant_id = ? AND id = ?").run(state.previous_status || 'occupied', rid, t.id);
          if (input.payload.reason === 'waiter_present') {
            db.prepare('UPDATE restaurant_tables SET last_service_at = ? WHERE restaurant_id = ? AND id = ?').run(occurredAt, rid, t.id);
            db.prepare('UPDATE table_visits SET first_service_at = COALESCE(first_service_at, ?) WHERE restaurant_id = ? AND table_id = ? AND closed_at IS NULL').run(occurredAt, rid, t.id);
          }
          db.prepare('INSERT INTO vision_events (id, restaurant_id, table_id, event_type, severity, source, payload_json, occurred_at, acknowledged_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(input.eventId, rid, t.id, input.eventType, 'info', input.source, JSON.stringify({ ...input.payload, analysisId: input.analysisId }), occurredAt, receivedAt);
        }
        db.prepare('UPDATE vision_tracking SET occurred_at = ?, alert_id = NULL WHERE restaurant_id = ? AND table_id = ?').run(occurredAt, rid, t.id);
      }
    }
    const result = { eventId: input.eventId, duplicate: false, applied: reason === 'applied', reason };
    db.prepare('INSERT INTO vision_receipts VALUES (?, ?, ?, ?, ?, ?)').run(rid, input.eventId, device.id, fingerprint, JSON.stringify(result), receivedAt);
    return result;
  });
}
