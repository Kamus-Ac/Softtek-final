import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { simulationEnvironment } from '../apps/gestion/simulation/profile.mjs';

test('simulación fuerza base, puertos, orígenes y build aislados sin mutar el entorno', () => {
  const inherited = {
    DATABASE_URL: 'postgresql://unused.invalid/db',
    RESTAURANT_E2E: '1',
    NODE_ENV: 'production',
  };
  const result = simulationEnvironment(
    'C:/example',
    'gestion-simulation.sqlite',
    inherited,
  );
  assert.equal(inherited.RESTAURANT_E2E, '1');
  assert.equal(result.RESTAURANT_E2E, '0');
  assert.equal(result.RESTAURANT_SIMULATION, '1');
  assert.equal(result.INITIALIZE_TEST_DATABASE, 'false');
  assert.equal(result.ENVIRONMENT, 'development');
  assert.match(
    result.DATABASE_URL,
    /^sqlite:\/\/\/.*services\/data\/gestion-simulation\.sqlite$/,
  );
  assert.equal(result.NEXT_PUBLIC_BETA_API, 'http://127.0.0.1:3151');
  assert.equal(result.BETA_API_URL, result.NEXT_PUBLIC_BETA_API);
  assert.equal(result.PUBLIC_ORIGIN, 'http://127.0.0.1:5185');
  assert.deepEqual(JSON.parse(result.CORS_ORIGINS), [
    'http://127.0.0.1:5184',
    'http://127.0.0.1:5185',
  ]);
  for (const name of [
    '../beta.sqlite',
    'beta.sqlite',
    'gestion-simulation.sqlite/../../beta.sqlite',
  ])
    assert.throws(() => simulationEnvironment('C:/example', name), /inválido/);
});

test('QA de simulación usa otros puertos y conserva los datos de la sesión manual', () => {
  const result = simulationEnvironment(
    'C:/example',
    'gestion-simulation-abcd.sqlite',
    {},
    true,
  );
  assert.equal(result.RESTAURANT_SIMULATION_QA, '1');
  assert.equal(result.NEXT_PUBLIC_BETA_API, 'http://127.0.0.1:13151');
  assert.equal(result.NEXT_PUBLIC_GESTION_ORIGIN, 'http://127.0.0.1:15184');
  assert.equal(result.PUBLIC_ORIGIN, 'http://127.0.0.1:15185');
  assert.deepEqual(JSON.parse(result.CORS_ORIGINS), [
    'http://127.0.0.1:15184',
    'http://127.0.0.1:15185',
  ]);
  assert.match(result.DATABASE_URL, /gestion-simulation-abcd\.sqlite$/);
  assert.equal(
    simulationEnvironment('C:/example', 'gestion-simulation.sqlite', {})
      .RESTAURANT_SIMULATION_QA,
    '0',
  );
});

test('datos precargados tienen IDs únicos y cubren todas las secciones actuales', () => {
  const root = resolve(import.meta.dirname, '..');
  const read = (file) =>
    JSON.parse(
      readFileSync(resolve(root, 'apps/gestion/simulation', file), 'utf8'),
    );
  const fixture = read('fixtures.json');
  const guide = read('recorrido.json');
  for (const key of ['tables', 'products', 'users'])
    assert.equal(
      new Set(fixture[key].map((row) => row.id)).size,
      fixture[key].length,
    );
  assert.equal(fixture.tables.length, 10);
  assert.equal(fixture.layout.areas.length, 2);
  assert.equal(guide.steps.length, 14);
  assert.match(guide.pending, /Inventario/);
  assert.equal(fixture.waiting.guestCount, null);
});
