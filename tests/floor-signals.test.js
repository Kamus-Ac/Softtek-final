import test from 'node:test';
import assert from 'node:assert/strict';
import { seatingPlan } from '../apps/gestion/src/features/floor/visual-service.ts';
test('el 3D no deduce platos a partir de cantidades o del avance global', () => {
  const placement = {
    tableId: '1',
    x: 3,
    z: 3,
    width: 1.4,
    depth: 1.4,
    rotation: 0,
    shape: 'round',
  };
  const row = table('1', {
    seats: 4,
    activeVisit: { guestCount: 3, meal: { phase: 'dining' } },
    serviceOrders: [order('o', 'served')],
  });
  let seats = seatingPlan(placement, row, row);
  assert.equal(seats.filter((row) => row.guest).length, 3);
  assert.ok(seats.every((row) => row.state === 'unknown'));
  row.activeVisit.visual = {
    places: [
      { place: 1, state: 'eating' },
      { place: 2, state: 'dirty' },
      { place: 3, state: 'waiting' },
    ],
  };
  seats = seatingPlan(placement, row, row);
  assert.deepEqual(
    seats.slice(0, 3).map((row) => row.state),
    ['eating', 'dirty', 'waiting'],
  );
});
test('los lugares desconocidos no crean personas y el límite visual no pierde datos', () => {
  const placement = {
    tableId: '1',
    x: 3,
    z: 3,
    width: 2,
    depth: 2,
    rotation: 45,
    shape: 'rectangle',
  };
  const row = table('1', { seats: 30, activeVisit: { guestCount: null } });
  assert.equal(
    seatingPlan(placement, row, row).filter((row) => row.guest).length,
    0,
  );
  row.activeVisit.guestCount = 30;
  row.activeVisit.visual = { places: [{ place: 30, state: 'dirty' }] };
  const seats = seatingPlan(placement, row, row);
  assert.equal(seats.length, 8);
  assert.equal(row.activeVisit.visual.places[0].place, 30);
  assert.ok(
    seats.every(
      (row) => Number.isFinite(row.plateX) && Number.isFinite(row.plateZ),
    ),
  );
});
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
  layoutServiceBadges,
  overlaps,
} from '../apps/gestion/src/features/floor/service-badges.ts';
import {
  occupancy,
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

test('las unidades listas abren revisión y nunca se convierten en entrega completa', () => {
  const partial = {
    ...order('partial', 'preparing'),
    readyPreparations: 1,
    servedPreparations: 1,
  };
  const row = table('1', { serviceOrders: [partial] });
  let signal = serviceSignal(row, now, 180);
  assert.equal(signal.kind, 'ready');
  assert.equal(signal.verb, 'Revisar unidades listas');
  assert.deepEqual(signal.ready, []);
  assert.deepEqual(signal.partialReady, [partial]);
  assert.match(signal.detail, /1 preparaciones listas/);
  partial.readyPreparations = 0;
  signal = serviceSignal(row, now, 180);
  assert.equal(signal.label, 'Falta entregar');
  assert.equal(signal.kind, 'pending');
  assert.equal(signal.served.length, 0);
  partial.readyPreparations = null;
  partial.servedPreparations = null;
  assert.equal(serviceSignal(row, now, 180).label, 'En cocina');
  row.serviceOrders.push(order('complete', 'ready'));
  partial.readyPreparations = 1;
  assert.deepEqual(
    serviceSignal(row, now, 180).ready.map((row) => row.id),
    ['complete'],
  );
});

test('los globos priorizan acciones sin superponerse ni salir del visor', () => {
  const anchors = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    x: 134 + (i % 3),
    y: 180 + (i % 4),
    priority: i === 42 ? 0 : 5,
    rank: i,
  }));
  for (const [width, height] of [
    [268, 360],
    [700, 440],
    [1400, 650],
  ]) {
    const boxes = layoutServiceBadges(anchors, width, height);
    assert.ok(boxes.length > 0);
    assert.equal(boxes[0].id, '42');
    assert.ok(boxes.length <= (width < 480 ? 6 : 18));
    for (const [index, box] of boxes.entries()) {
      assert.ok(box.x >= 8 && box.y >= 8);
      assert.ok(box.x + box.width <= width - 8 + 0.01);
      assert.ok(box.y + box.height <= height - 8 + 0.01);
      assert.ok(boxes.slice(index + 1).every((other) => !overlaps(box, other)));
    }
    assert.deepEqual(layoutServiceBadges(anchors, width, height), boxes);
  }
});
test('los globos respetan el detalle reservado y no inventan ubicación fuera de pantalla', () => {
  const reserved = { x: 100, y: 80, width: 256, height: 128 };
  const rows = [
    { id: 'inside', x: 200, y: 200, priority: 0, rank: 0 },
    { id: 'outside', x: -5, y: 200, priority: 0, rank: 1 },
  ];
  const boxes = layoutServiceBadges(rows, 700, 440, [reserved]);
  assert.equal(boxes.length, 1);
  assert.equal(boxes[0].id, 'inside');
  assert.equal(overlaps(boxes[0], reserved), false);
  assert.deepEqual(layoutServiceBadges(rows, 40, 50), []);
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

test('2D, 3D y lista comparten ocupación: libre, reservada u ocupada', () => {
  const reservation = {
    id: 'r1',
    name: 'Ana',
    guests: 2,
    startsAt: '2026-12-03T20:30:00Z',
    endsAt: '2026-12-03T22:00:00Z',
  };
  const free = table('1', { status: 'free', activeVisit: null });
  assert.equal(occupancy(free).kind, 'free');
  assert.equal(serviceSignal(free, now, 120).kind, 'free');

  const booked = { ...free, upcomingReservation: reservation };
  assert.equal(occupancy(booked).kind, 'reserved');
  assert.equal(occupancy(booked).short, 'Reservada 14:30');
  assert.equal(serviceSignal(booked, now, 120).kind, 'reserved');
  assert.notEqual(occupancy(booked).color, occupancy(free).color);

  // Una visita abierta manda sobre la reserva, aunque el estado diga libre.
  const seated = { ...booked, activeVisit: { id: 'v', openedAt: ago(60) } };
  assert.equal(occupancy(seated).kind, 'occupied');
  for (const status of ['occupied', 'ordered', 'waiting', 'bill'])
    assert.equal(occupancy(table('2', { status })).kind, 'occupied');

  const blocked = { ...booked, availability: 'blocked' };
  assert.equal(occupancy(blocked).kind, 'blocked');
});
