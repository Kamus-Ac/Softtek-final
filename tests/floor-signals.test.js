import test from 'node:test';
import assert from 'node:assert/strict';
test('recogida y lugares sin comida requieren observaciones manuales', () => {
  const row = table('1', { serviceOrders: [order('o', 'served')] });
  row.activeVisit.visual = {
    revision: 1,
    updatedAt: ago(20),
    source: 'manual',
    places: [
      { place: 1, state: 'dirty' },
      { place: 2, state: 'waiting' },
    ],
  };
  assert.equal(serviceSignal(row, now, 180).kind, 'clearing');
  row.activeVisit.visual.places[0].state = 'clear';
  assert.equal(serviceSignal(row, now, 180).kind, 'missing');
  row.activeVisit.visual.places = [];
  assert.equal(serviceSignal(row, now, 180).kind, 'served');
});
import {
  serviceSignal,
  serviceQueue,
} from '../apps/gestion/src/features/floor/service-signals.ts';
const now = Date.parse('2026-12-03T18:00:00Z');
const ago = (seconds) => new Date(now - seconds * 1000).toISOString();
const table = (id, extra = {}) => ({
  id,
  label: 'Mesa ' + id,
  seats: 4,
  status: 'ordered',
  availability: 'ready',
  serviceOrders: [],
  activeVisit: { id: id + '-v', openedAt: ago(300), firstServiceAt: ago(240) },
  ...extra,
});
const order = (id, status, seconds = 60) => ({
  id,
  item: 'Tacos × 2',
  status,
  createdAt: ago(seconds + 100),
  updatedAt: ago(seconds),
});

test('prioriza espera vencida, entrega y cuenta con desempate por antigüedad', () => {
  const rows = [
    table('bill', { status: 'bill' }),
    table('ready-new', { serviceOrders: [order('o1', 'ready', 30)] }),
    table('urgent', {
      status: 'waiting',
      activeVisit: { openedAt: ago(500), firstServiceAt: null },
    }),
    table('ready-old', { serviceOrders: [order('o2', 'ready', 90)] }),
  ];
  assert.deepEqual(
    serviceQueue(rows, now, 180).map((row) => row.table.id),
    ['urgent', 'ready-old', 'ready-new', 'bill'],
  );
});
test('entrega no implica comiendo; terminar nunca se infiere por tiempo', () => {
  const delivered = table('1', {
    serviceOrders: [order('o', 'served', 99999)],
  });
  assert.equal(serviceSignal(delivered, now, 180).kind, 'served');
  delivered.activeVisit.meal = {
    phase: 'dining',
    updatedAt: ago(9999),
    revision: 1,
  };
  assert.equal(serviceSignal(delivered, now, 180).kind, 'dining');
  delivered.activeVisit.meal.phase = 'finishing';
  assert.equal(serviceSignal(delivered, now, 180).kind, 'finishing');
});

test('una alerta posterior no se presenta como primera atención', () => {
  const result = serviceSignal(
    table('1', { status: 'waiting', serviceOrders: [order('one', 'served')] }),
    now,
    180,
  );
  assert.equal(result.kind, 'attention');
  assert.equal(result.verb, 'Ver mesa');
});
test('pendientes identifican pedidos sin fingir entrega parcial por platillo', () => {
  const result = serviceSignal(
    table('1', {
      serviceOrders: [order('one', 'served'), order('two', 'preparing')],
    }),
    now,
    180,
  );
  assert.equal(result.label, 'Falta entregar');
  assert.equal(result.pending[0].id, 'two');
  assert.equal(result.served.length, 1);
});
test('sin fecha o sin órdenes no inventa urgencia; no asigna mesas no disponibles', () => {
  assert.equal(
    serviceSignal(
      table('1', { status: 'waiting', activeVisit: null }),
      now,
      180,
    ).kind,
    'welcome',
  );
  assert.equal(
    serviceSignal(
      table('1', { serviceOrders: undefined, activeVisit: null }),
      now,
      180,
    ).known,
    false,
  );
  assert.equal(
    serviceSignal(
      table('1', { status: 'free', availability: 'blocked' }),
      now,
      180,
    ).kind,
    'blocked',
  );
  assert.equal(
    serviceSignal(table('1', { status: 'free', activeVisit: null }), now, 180)
      .kind,
    'free',
  );
});
