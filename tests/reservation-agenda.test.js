import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agenda,
  reservationDay,
  reservationShift,
  reservationTime,
} from '../apps/gestion/src/features/reservations/agenda.ts';
const filters = { date: '', shift: '', status: '', query: '' };
const rows = [
  {
    id: 'later',
    name: 'María',
    email: 'maria@test.local',
    tableLabel: 'Mesa 2',
    guests: 3,
    startsAt: '2026-12-07T01:00:00Z',
    status: 'confirmed',
  },
  {
    id: 'earlier',
    name: 'Ana',
    email: 'ana@test.local',
    tableLabel: 'Barra',
    guests: 1,
    startsAt: '2026-12-06T18:00:00Z',
    status: 'cancelled',
  },
  {
    id: 'morning',
    name: 'Juan',
    email: 'juan@test.local',
    tableLabel: 'Mesa 3',
    guests: 2,
    startsAt: '2026-12-06T17:59:00Z',
    status: 'arrived',
  },
];
test('agenda usa el día y las franjas CDMX aunque cambie el día UTC', () => {
  assert.equal(reservationDay(rows[0].startsAt), '2026-12-06');
  assert.equal(reservationTime(rows[0].startsAt), '19:00');
  assert.equal(reservationShift(rows[0].startsAt), 'evening');
  assert.equal(reservationShift(rows[1].startsAt), 'afternoon');
  assert.equal(reservationShift(rows[2].startsAt), 'morning');
  assert.equal(reservationShift('2026-12-07T00:00:00Z'), 'evening');
  assert.equal(reservationShift('2026-12-07T06:00:00Z'), 'morning');
});
test('combina búsqueda sin acentos, estado, fecha y turno sin mutar la lista', () => {
  const before = structuredClone(rows);
  assert.deepEqual(
    agenda(rows, {
      ...filters,
      query: '  maria  ',
      date: '2026-12-06',
      status: 'confirmed',
      shift: 'evening',
    })[0].reservations.map((row) => row.id),
    ['later'],
  );
  assert.deepEqual(
    agenda(rows, { ...filters, query: 'barra' })[0].reservations.map(
      (row) => row.id,
    ),
    ['earlier'],
  );
  assert.deepEqual(agenda(rows, { ...filters, date: '2026-12-07' }), []);
  assert.deepEqual(
    agenda(rows, filters)[0].reservations.map((row) => row.id),
    ['morning', 'earlier', 'later'],
  );
  assert.deepEqual(rows, before);
});
test('una fecha desconocida permanece desconocida y se coloca al final', () => {
  const result = agenda(
    [...rows, { ...rows[0], id: 'unknown', startsAt: '' }],
    filters,
  );
  assert.equal(result.at(-1).date, '');
  assert.equal(reservationTime('invalid'), 'Sin hora registrada');
  assert.deepEqual(agenda([], filters), []);
});
