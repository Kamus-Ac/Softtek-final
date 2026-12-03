import test from 'node:test';
import assert from 'node:assert/strict';
import { elapsed } from '../apps/gestion/src/features/floor/elapsed.ts';

test('contador conserva desconocido frente a cero y no depende del inicio de sesión', () => {
  const start = '2026-12-02T12:00:00Z';
  const now = Date.parse('2026-12-02T13:02:03Z');
  assert.equal(elapsed(start, now), '1:02:03');
  assert.equal(elapsed(start, Date.parse(start)), '00:00');
  assert.equal(elapsed(null, now), 'Sin fecha');
  assert.equal(elapsed('invalid', now), 'Sin fecha');
  assert.equal(elapsed('2026-12-03T12:00:00Z', now), 'Fecha por verificar');
});
