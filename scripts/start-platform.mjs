import { resolve } from 'node:path';
import { root, python, launch, stopOwned, waitForUrl } from './processes.mjs';

const development = process.argv.includes('--dev');
const mode = development ? 'dev' : 'start';
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  stopOwned(children);
  process.exitCode = code;
}
function watch(child) {
  children.push(child);
  child.on('exit', (code) => {
    if (!stopping) stop(code || 1);
  });
  return child;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
try {
  const api = watch(
    launch({
      name: 'services',
      command: python,
      args: [
        '-m',
        'restaurant_backend.cli',
        'serve',
        ...(development ? ['--reload'] : []),
      ],
      cwd: resolve(root, 'services'),
    }),
  );
  await waitForUrl('http://127.0.0.1:3150/health', api);
  if (!stopping) {
    for (const [i, name] of ['gestion', 'publica'].entries())
      watch(
        launch({
          name,
          args: [
            'node_modules/next/dist/bin/next',
            mode,
            '--hostname',
            '127.0.0.1',
            '--port',
            String(5174 + i),
          ],
          cwd: resolve(root, 'apps', name),
        }),
      );
    process.stdout.write(
      'Gestión: http://127.0.0.1:5174 · Pública: http://127.0.0.1:5175 · API: http://127.0.0.1:3150/docs\n',
    );
  }
} catch (error) {
  process.stderr.write(error.message + '\n');
  stop(1);
}
