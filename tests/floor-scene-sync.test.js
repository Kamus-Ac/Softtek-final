import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  floorSceneCopy,
  floorSceneFiles,
  floorSceneSource,
} from '../scripts/floor-scene-files.mjs';

const root = resolve(import.meta.dirname, '..');
const read = (dir, file) => readFileSync(resolve(root, dir, file), 'utf8');

test('Zomak-Go usa el mismo visor 2D/3D que Gestión', () => {
  assert.deepEqual(
    readdirSync(resolve(root, floorSceneCopy)).sort(),
    [...floorSceneFiles].sort(),
  );
  for (const file of floorSceneFiles)
    assert.equal(
      read(floorSceneCopy, file),
      read(floorSceneSource, file),
      file + ' difiere: ejecuta node scripts/sync-floor-scene.mjs',
    );
});

test('el mapa público no recibe datos de servicio de Gestión', () => {
  const map = read(
    'apps/publica/src/features/restaurants/components',
    'FloorMap.tsx',
  );
  assert.match(map, /operations: \[\]/);
  assert.match(map, /serviceProps: false/);
});
