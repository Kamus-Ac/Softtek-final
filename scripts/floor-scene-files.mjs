/**
 * Motor del plano 2D/3D que Gestión y Zomak-Go comparten. La fuente es
 * `apps/gestion/src/features/floor`; Zomak-Go guarda una copia idéntica en
 * `apps/publica/src/features/floor-scene` porque cada app se despliega sola.
 * Tras cambiar alguno en Gestión: `node scripts/sync-floor-scene.mjs`.
 */
export const floorSceneSource = 'apps/gestion/src/features/floor';
export const floorSceneCopy = 'apps/publica/src/features/floor-scene';
export const floorSceneFiles = [
  'diorama.ts',
  'elapsed.ts',
  'occupancy.ts',
  'scene.ts',
  'service-badges.ts',
  'service-glyph.ts',
  'service-icons.ts',
  'service-props.ts',
  'service-signals.ts',
  'types.ts',
  'visual-service.ts',
];
