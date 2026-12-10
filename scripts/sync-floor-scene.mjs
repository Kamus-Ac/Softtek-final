import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  floorSceneCopy,
  floorSceneFiles,
  floorSceneSource,
} from './floor-scene-files.mjs';

const root = resolve(import.meta.dirname, '..');
mkdirSync(resolve(root, floorSceneCopy), { recursive: true });
for (const file of floorSceneFiles)
  copyFileSync(
    resolve(root, floorSceneSource, file),
    resolve(root, floorSceneCopy, file),
  );
console.log(
  `Plano 2D/3D copiado de ${floorSceneSource} a ${floorSceneCopy} (${floorSceneFiles.length} archivos).`,
);
