import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root } from './processes.mjs';

const apiPort = process.env.E2E_API_PORT || '13150';
const gestionPort = process.env.E2E_GESTION_PORT || '15174';
const publicPort = process.env.E2E_PUBLIC_PORT || '15175';
const env = {
  ...process.env,
  RESTAURANT_E2E: '1',
  E2E_API_PORT: apiPort,
  E2E_GESTION_PORT: gestionPort,
  E2E_PUBLIC_PORT: publicPort,
  NEXT_PUBLIC_BETA_API: 'http://127.0.0.1:' + apiPort,
  BETA_API_URL: 'http://127.0.0.1:' + apiPort,
  NEXT_PUBLIC_PUBLIC_ORIGIN: 'http://127.0.0.1:' + publicPort,
  NEXT_PUBLIC_GESTION_ORIGIN: 'http://127.0.0.1:' + gestionPort,
  PUBLIC_ORIGIN: 'http://127.0.0.1:' + publicPort,
};
for (const app of ['gestion', 'publica']) {
  const result = spawnSync(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'build'],
    {
      cwd: resolve(root, 'apps', app),
      env,
      stdio: 'inherit',
      windowsHide: true,
    },
  );
  if (result.status !== 0) process.exit(result.status || 1);
}
const result = spawnSync(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)],
  { cwd: root, env, stdio: 'inherit', windowsHide: true },
);
process.exit(result.status || 0);
