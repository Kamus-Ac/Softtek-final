import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { root, python, launch, stopOwned, waitForUrl } from './processes.mjs';
import {
  simulationEnvironment,
  simulationPorts as normalPorts,
  simulationQaPorts,
} from '../apps/gestion/simulation/profile.mjs';

const flags = process.argv.slice(2);
if (
  flags.some(
    (flag) => !['--fresh', '--prepare-only', '--qa', '--visual'].includes(flag),
  )
)
  throw new Error(
    'Opciones admitidas: --fresh, --prepare-only, --qa y --visual',
  );
const simulationPorts = flags.includes('--qa')
  ? simulationQaPorts
  : normalPorts;
const filename =
  flags.includes('--fresh') ||
  flags.includes('--qa') ||
  flags.includes('--visual')
    ? 'gestion-simulation-' + randomUUID() + '.sqlite'
    : 'gestion-simulation.sqlite';
const env = simulationEnvironment(
  root,
  filename,
  process.env,
  flags.includes('--qa'),
);
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  stopOwned(children);
  process.exitCode = code;
}
function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      'No se pudo preparar la simulación (código ' + result.status + ').',
    );
}
function watch(child) {
  children.push(child);
  child.on('exit', (code) => {
    if (!stopping) stop(code || 1);
  });
  return child;
}
async function checkPort(port) {
  await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', () =>
      reject(
        new Error(
          'El puerto ' + port + ' está ocupado; cierra la simulación anterior.',
        ),
      ),
    );
    server.listen(port, '127.0.0.1', () => server.close(resolvePort));
  });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
try {
  if (!flags.includes('--prepare-only'))
    for (const port of Object.values(simulationPorts)) await checkPort(port);
  // Verifica destino ANTES de migrar: nunca usa DATABASE_URL del entorno normal.
  run(
    python,
    [
      '-c',
      'from restaurant_backend.modules.simulation.seed import validate_target; from restaurant_backend.core.config import Settings; validate_target(Settings())',
    ],
    resolve(root, 'services'),
  );
  for (const command of ['migrate', 'seed-simulation'])
    run(
      python,
      [
        '-m',
        'restaurant_backend.cli',
        command,
        ...(command === 'seed-simulation' && flags.includes('--visual')
          ? ['--visual']
          : []),
      ],
      resolve(root, 'services'),
    );
  process.stdout.write('Base de simulación: services/data/' + filename + '\n');
  if (!flags.includes('--prepare-only')) {
    for (const app of ['gestion', 'publica'])
      run(
        process.execPath,
        ['node_modules/next/dist/bin/next', 'build'],
        resolve(root, 'apps', app),
      );
    const api = watch(
      launch({
        name: 'API de simulación',
        command: python,
        args: [
          '-m',
          'restaurant_backend.cli',
          'serve',
          '--port',
          String(simulationPorts.api),
        ],
        cwd: resolve(root, 'services'),
        env,
      }),
    );
    await waitForUrl(
      'http://127.0.0.1:' + simulationPorts.api + '/health',
      api,
    );
    for (const app of ['gestion', 'publica']) {
      if (stopping) break;
      const child = watch(
        launch({
          name: app + ' de simulación',
          args: [
            'node_modules/next/dist/bin/next',
            'start',
            '--hostname',
            '127.0.0.1',
            '--port',
            String(simulationPorts[app]),
          ],
          cwd: resolve(root, 'apps', app),
          env,
        }),
      );
      await waitForUrl('http://127.0.0.1:' + simulationPorts[app], child);
    }
    if (!stopping)
      process.stdout.write(
        'SIMULACIÓN · Gestión http://127.0.0.1:' +
          simulationPorts.gestion +
          ' · Pública http://127.0.0.1:' +
          simulationPorts.publica +
          '/la-terraza-simulacion\nAcceso: admin@simulation.test · simula1234 · Ctrl+C para detener.\n',
      );
  }
} catch (error) {
  process.stderr.write(error.message + '\n');
  stop(1);
}
