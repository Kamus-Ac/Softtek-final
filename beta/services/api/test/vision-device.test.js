import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { createApplication } from '../src/server.js';
import { openDatabase } from '../src/db.js';
import { migratePlatform } from '../src/platform-db.js';
import { authenticateDevice, registerDevice, ingestTrackedEvent } from '../src/vision-device.js';

async function fixture(t) {
  const app = createApplication({ db: openDatabase(':memory:') });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  t.after(() => app.close());
  const url = 'http://127.0.0.1:' + app.server.address().port;
  const base = '/api/restaurants/demo';
  async function call(path, { token, method = 'GET', body, status = 200 } = {}) {
    const response = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(data));
    return data;
  }
  const login = async email => (await call('/api/auth/login', { method: 'POST', body: { email, password: 'demo1234' } })).accessToken;
  const manager = await login('admin@demo.local');
  const device = await call(base + '/vision/devices', { method: 'POST', token: manager, body: { name: 'SAM laptop' }, status: 201 });
  const analysisId = randomUUID();
  const start = Date.now() - 300000;
  const event = (eventType = 'table_unattended', overrides = {}) => ({
    eventId: randomUUID(), analysisId, tableId: 't2', eventType,
    occurredAt: new Date(start + (eventType === 'table_attended' ? 10000 : 0)).toISOString(),
    source: 'sam2-annotated-video',
    payload: { inference: true, frameIndex: eventType === 'table_attended' ? 500 : 450,
      secondsSinceService: eventType === 'table_attended' ? 100 : 90,
      ...(eventType === 'table_attended' ? { reason: 'waiter_present' } : {}) }, ...overrides
  });
  const ingest = (body, status = 202, token = device.token) => call(base + '/vision/ingest', { method: 'POST', token, body, status });
  return { ...app, call, login, manager, device, event, ingest, base, url };
}

test('migra bases beta existentes sin borrar datos y es idempotente', () => {
  const db = openDatabase(':memory:');
  try {
    migratePlatform(db);
    db.prepare("UPDATE restaurant_tables SET label = 'Conservar' WHERE id = 't2'").run();
    migratePlatform(db);
    assert.equal(db.prepare("SELECT label FROM restaurant_tables WHERE id = 't2'").get().label, 'Conservar');
    assert.equal(db.prepare('SELECT count(*) AS n FROM schema_migrations WHERE version=4').get().n, 1);
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  } finally { db.close(); }
});

test('el token se entrega una sola vez, solo se guarda su hash y puede revocarse', async t => {
  const { db, call, manager, device, base } = await fixture(t);
  assert.equal(device.token.length, 64);
  const stored = db.prepare('SELECT * FROM vision_devices WHERE id=?').get(device.id);
  assert.notEqual(stored.token_hash, device.token);
  assert.equal(Object.hasOwn(stored, 'token'), false);
  const devices = await call(base + '/vision/devices', { token: manager });
  assert.equal(devices[0].id, device.id);
  assert.equal(Object.hasOwn(devices[0], 'token'), false);
  assert.equal(Object.hasOwn(devices[0], 'token_hash'), false);
  await call(base + '/vision/devices/' + device.id, { token: manager, method: 'DELETE' });
  await call(base + '/vision/config', { token: device.token, status: 401 });
});

test('la BD rechaza referencias de visión entre restaurantes incluso sin filtros de API', async t => {
  const { db, device } = await fixture(t);
  db.prepare('INSERT INTO restaurants(id, slug, name, city) VALUES (?, ?, ?, ?)').run('other', 'other', 'Otro', 'Puebla');
  assert.throws(() => db.prepare('INSERT INTO vision_receipts VALUES (?, ?, ?, ?, ?, ?)').run('other', randomUUID(), device.id, 'hash', '{}', new Date().toISOString()), /FOREIGN KEY/);
  assert.throws(() => db.prepare('INSERT INTO vision_tracking VALUES (?, ?, ?, ?, ?, NULL, NULL)').run('other', 't2', new Date().toISOString(), randomUUID(), device.id), /FOREIGN KEY/);
});

test('el recibo idempotente y la credencial sobreviven a reiniciar SQLite', () => {
  const directory = mkdtempSync(join(tmpdir(), 'softtek-vision-'));
  let db;
  try {
    const filename = join(directory, 'beta.sqlite');
    db = openDatabase(filename);
    migratePlatform(db);
    const device = registerDevice(db, 'demo', { name: 'Reinicio' });
    const input = { eventId: randomUUID(), analysisId: randomUUID(), tableId: 't2', eventType: 'table_unattended',
      occurredAt: new Date(Date.now() - 10000).toISOString(), source: 'sam2-annotated-video',
      payload: { inference: true, frameIndex: 450, secondsSinceService: 90 } };
    assert.equal(ingestTrackedEvent(db, 'demo', device, input).duplicate, false);
    db.close();
    db = openDatabase(filename);
    migratePlatform(db);
    const restoredDevice = authenticateDevice(db, 'demo', 'Bearer ' + device.token);
    assert.equal(ingestTrackedEvent(db, 'demo', restoredDevice, input).duplicate, true);
    assert.equal(db.prepare('SELECT count(*) AS n FROM vision_events WHERE id=?').get(input.eventId).n, 1);
    assert.equal(db.prepare("SELECT status FROM restaurant_tables WHERE id='t2'").get().status, 'waiting');
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  } finally {
    db?.close();
    rmSync(directory, { recursive: true });
  }
});

test('dispositivo no usa rutas de personal y personal no suplanta dispositivo', async t => {
  const { call, manager, device, login, base } = await fixture(t);
  await call(base + '/tables', { token: device.token, status: 401 });
  await call(base + '/vision/config', { token: manager, status: 401 });
  await call(base + '/vision/config', { status: 401 });
  for (const address of ['mesero@demo.local', 'cocina@demo.local', 'cliente@demo.local']) {
    await call(base + '/vision/devices', { token: await login(address), method: 'POST', body: { name: 'No autorizado' }, status: 403 });
  }
});

test('configuración y zonas están aisladas por restaurante sin credenciales de cámara', async t => {
  const { call, manager, device, login, base, db } = await fixture(t);
  await call(base + '/zones', { token: manager, method: 'POST', body: { tableId: 't2', points: [[0, 0], [1, 0], [1, 1]] } });
  await call(base + '/vision/source', { token: manager, method: 'PUT', body: { kind: 'camera', label: 'Privada', url: 'rtsp://user:secret@localhost/live' } });
  const config = await call(base + '/vision/config', { token: device.token });
  assert.equal(config.thresholdSeconds, 90);
  assert.deepEqual(config.zones, [{ tableId: 't2', points: [[0, 0], [1, 0], [1, 1]] }]);
  assert.equal(JSON.stringify(config).includes('secret'), false);
  const admin = await login('plataforma@demo.local');
  const other = await call('/api/restaurants', { token: admin, method: 'POST', body: { name: 'Otro', slug: 'otro', city: 'Puebla' }, status: 201 });
  await call('/api/restaurants/' + other.id + '/vision/config', { token: device.token, status: 403 });
  await call('/api/restaurants/' + other.id + '/vision/devices/' + device.id, { token: admin, method: 'DELETE', status: 404 });
  db.prepare('UPDATE restaurants SET active=0 WHERE id=?').run('demo');
  await call(base + '/vision/config', { token: device.token, status: 403 });
});

test('SAM abre y cierra una alerta; restaura estado previo y notifica WebSocket', async t => {
  const { call, manager, event, ingest, base, url, db } = await fixture(t);
  const ws = new WebSocket(url.replace('http', 'ws') + '/ws');
  t.after(() => ws.terminate());
  await once(ws, 'open');
  const connected = once(ws, 'message');
  ws.send(JSON.stringify({ token: manager, restaurantId: 'demo' }));
  await connected;
  const changed = once(ws, 'message');
  const opened = event();
  assert.deepEqual(await ingest(opened), { eventId: opened.eventId, duplicate: false, applied: true, reason: 'applied' });
  assert.equal(JSON.parse(String((await changed)[0])).entity, 'vision-events');
  assert.equal((await call(base + '/tables', { token: manager })).find(t => t.id === 't2').status, 'waiting');
  const close = event('table_attended');
  assert.equal((await ingest(close)).applied, true);
  assert.equal((await call(base + '/tables', { token: manager })).find(t => t.id === 't2').status, 'occupied');
  const alerts = await call(base + '/vision-events', { token: manager });
  assert.equal(alerts.find(v => v.id === opened.eventId).acknowledgedAt !== null, true);
  assert.equal(alerts.find(v => v.id === close.eventId).eventType, 'table_attended');
  assert.notEqual(db.prepare("SELECT last_service_at FROM restaurant_tables WHERE id='t2'").get().last_service_at, null);
});

test('reintentos son persistentes e insensibles al orden de claves; ID distinto contenido es 409', async t => {
  const { db, event, ingest, device } = await fixture(t);
  const input = event();
  await ingest(input);
  const reordered = Object.fromEntries(Object.entries(input).reverse());
  reordered.payload = Object.fromEntries(Object.entries(input.payload).reverse());
  assert.equal((await ingest(reordered)).duplicate, true);
  assert.equal(db.prepare('SELECT count(*) AS n FROM vision_events WHERE id=?').get(input.eventId).n, 1);
  await ingest({ ...input, payload: { ...input.payload, secondsSinceService: 91 } }, 409);
  assert.equal(db.prepare('SELECT count(*) AS n FROM vision_receipts').get().n, 1);
  const otherDevice = db.prepare('SELECT id FROM vision_devices WHERE id=?').get(device.id);
  assert.ok(otherDevice);
});

test('eventos atrasados y cierres sin apertura no reabren alertas', async t => {
  const { db, event, ingest } = await fixture(t);
  const close = event('table_attended');
  assert.equal((await ingest(close)).reason, 'no_matching_alert');
  assert.equal((await ingest(event())).reason, 'stale');
  assert.equal(db.prepare('SELECT count(*) AS n FROM vision_events').get().n, 0);
});

test('un cierre de otro análisis o dispositivo no resuelve la alerta actual', async t => {
  const { call, manager, event, ingest, base } = await fixture(t);
  const open = event();
  await ingest(open);
  assert.equal((await ingest(event('table_attended', { analysisId: randomUUID() }))).reason, 'no_matching_alert');
  const other = await call(base + '/vision/devices', { token: manager, method: 'POST', body: { name: 'Otra laptop' }, status: 201 });
  assert.equal((await ingest(event('table_attended'), 202, other.token)).reason, 'no_matching_alert');
  assert.equal((await call(base + '/vision-events', { token: manager })).find(e => e.id === open.eventId).acknowledgedAt, null);
});

test('salida del cliente no libera mesa ni registra visita de mesero', async t => {
  const { db, event, ingest } = await fixture(t);
  db.prepare("UPDATE restaurant_tables SET status='ordered' WHERE id='t2'").run();
  await ingest(event());
  const close = event('table_attended');
  close.payload.reason = 'table_empty';
  await ingest(close);
  const table = db.prepare("SELECT status, last_service_at FROM restaurant_tables WHERE id='t2'").get();
  assert.equal(table.status, 'ordered');
  assert.equal(table.last_service_at, null);
});

test('un pedido o cobro manual tiene prioridad sobre cierres de video', async t => {
  const { call, manager, event, ingest, base } = await fixture(t);
  await ingest(event());
  await call(base + '/orders', { token: manager, method: 'POST', status: 201, body: { tableId: 't2', items: [{ productId: 'p1', quantity: 1 }] } });
  assert.equal((await ingest(event('table_attended'))).reason, 'stale');
  assert.equal((await call(base + '/tables', { token: manager })).find(t => t.id === 't2').status, 'ordered');
});

test('validación de observaciones rechaza video, demo, duración y fechas inválidas', async t => {
  const { event, ingest, db } = await fixture(t);
  const variants = [
    { video: 'base64' }, { eventId: 'invalid' }, { analysisId: 'invalid' }, { source: 'guided-demo' },
    { occurredAt: '2026-12-01T08:00:00' }, { occurredAt: '2026-02-30T08:00:00Z' },
    { occurredAt: '2026-11-01T24:00:00Z' }, { occurredAt: new Date(Date.now() + 600000).toISOString() },
    { payload: { inference: false, frameIndex: 2, secondsSinceService: 90 } },
    { payload: { inference: true, frameIndex: -1, secondsSinceService: 90 } },
    { payload: { inference: true, frameIndex: 2, secondsSinceService: '90' } },
    { payload: { inference: true, frameIndex: 2, secondsSinceService: 2 } },
    { payload: { inference: true, frameIndex: 2, secondsSinceService: 90, image: 'base64' } },
    { payload: { inference: true, frameIndex: 2, secondsSinceService: 90, reason: 'table_empty' } }
  ];
  for (const mutation of variants) await ingest(event('table_unattended', mutation), 400);
  await ingest(event('table_attended', { payload: { inference: true, frameIndex: 2, secondsSinceService: 90 } }), 400);
  await ingest(event('table_unattended', { tableId: 't1' }), 409);
  await ingest(event('table_unattended', { tableId: 'foreign' }), 404);
  assert.equal(db.prepare('SELECT count(*) AS n FROM vision_receipts').get().n, 0);
});
