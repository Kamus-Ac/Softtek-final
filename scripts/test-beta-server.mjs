import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { root, python, launch, stopOwned } from './processes.mjs';

const apiPort = Number(process.env.E2E_API_PORT || 13150);
const ports = [
  Number(process.env.E2E_GESTION_PORT || 15174),
  Number(process.env.E2E_PUBLIC_PORT || 15175),
];
const name = process.argv[2];
if (!['api', 'gestion', 'publica'].includes(name))
  throw new Error('Indica api, gestion o publica.');
const databasePath =
  name === 'api'
    ? resolve(root, 'services', 'data', 'e2e-' + randomUUID() + '.sqlite')
    : undefined;
if (databasePath)
  mkdirSync(resolve(root, 'services', 'data'), { recursive: true });
const env = {
  ...process.env,
  RESTAURANT_E2E: '1',
  ENVIRONMENT: 'test',
  ZOMAK_AI_ENABLED: 'false',
  GEMINI_API_KEY: '',
  ...(databasePath
    ? { DATABASE_URL: 'sqlite:///' + databasePath.replaceAll('\\', '/') }
    : {}),
  INITIALIZE_TEST_DATABASE: 'true',
  CORS_ORIGINS: JSON.stringify(ports.map((port) => 'http://127.0.0.1:' + port)),
  BETA_API_URL: 'http://127.0.0.1:' + apiPort,
  PUBLIC_ORIGIN: 'http://127.0.0.1:' + ports[1],
};
const child =
  name === 'api'
    ? launch({
        name,
        command: python,
        args: [
          '-m',
          'restaurant_backend.cli',
          'serve',
          '--port',
          String(apiPort),
        ],
        cwd: resolve(root, 'services'),
        env,
      })
    : launch({
        name,
        args: [
          'node_modules/next/dist/bin/next',
          'start',
          '--hostname',
          '127.0.0.1',
          '--port',
          String(ports[name === 'gestion' ? 0 : 1]),
        ],
        cwd: resolve(root, 'apps', name),
        env,
      });
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  stopOwned([child]);
  if (databasePath) {
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      try {
        rmSync(databasePath + suffix, { force: true });
      } catch {
        console.warn('No se pudo limpiar la base temporal de esta prueba.');
      }
    }
  }
  process.exitCode = code;
}
child.on('exit', (code) => {
  if (!stopping) stop(code || 1);
});
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
