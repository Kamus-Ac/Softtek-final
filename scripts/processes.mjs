import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '..');
// Allows an explicitly selected interpreter on machines that restrict venv launchers.
export const python =
  process.env.RESTAURANT_PYTHON ||
  resolve(
    root,
    'services',
    '.venv',
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
  );
export function launch({
  name,
  command = process.execPath,
  args,
  cwd,
  env = process.env,
}) {
  if (!existsSync(command))
    throw new Error('Falta el entorno de ' + name + '. Ejecuta npm run setup.');
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  child.on('error', (error) =>
    process.stderr.write('[' + name + '] ' + error.message + '\n'),
  );
  return child;
}
export function stopOwned(children) {
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    else child.kill('SIGTERM');
  }
}
export async function waitForUrl(url, child, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw new Error('El proceso terminó antes de estar disponible.');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('No respondió el servicio: ' + url);
}
