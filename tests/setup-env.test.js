import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { parseEnv } from 'node:util';

const generated = [
  '.env',
  'services/.env',
  'apps/gestion/.env.local',
  'apps/publica/.env.local',
];
const repo = resolve(import.meta.dirname, '..');

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'zomak-setup-env-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of [
    'scripts/setup-env.mjs',
    '.env.example',
    'services/.env.example',
    'apps/gestion/.env.example',
    'apps/publica/.env.example',
  ]) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    copyFileSync(join(repo, path), join(dir, path));
  }
  return dir;
}

function setup(dir, overrides = {}) {
  const unrelated = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !/^(?:POSTGRES_|COMPOSE_|DATABASE_URL$|ENVIRONMENT$|INITIALIZE_TEST_DATABASE$|ZOMAK_AI_ENABLED$)/i.test(
          key,
        ),
    ),
  );
  const result = spawnSync(process.execPath, ['scripts/setup-env.mjs'], {
    cwd: dir,
    env: { ...unrelated, ...overrides },
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  return result;
}

const read = (dir, path) => readFileSync(join(dir, path), 'utf8');
const put = (dir, path, value) => writeFileSync(join(dir, path), value);

test('crea el entorno local, sincroniza credenciales y es idempotente', (t) => {
  const dir = fixture(t);
  const first = setup(dir);
  assert.equal(first.status, 0, first.stderr);
  const snapshots = generated.map((path) => read(dir, path));
  const compose = parseEnv(snapshots[0]);
  const backend = parseEnv(snapshots[1]);
  const url = new URL(backend.DATABASE_URL);
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(compose.POSTGRES_PASSWORD));
  assert.equal(url.protocol, 'postgresql+psycopg:');
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, compose.POSTGRES_PORT);
  assert.equal(url.username, compose.POSTGRES_USER);
  assert.equal(url.pathname.slice(1), compose.POSTGRES_DB);
  assert.ok(decodeURIComponent(url.password) === compose.POSTGRES_PASSWORD);
  assert.equal(backend.ENVIRONMENT, 'development');
  assert.equal(backend.ZOMAK_AI_ENABLED, 'false');
  assert.equal(backend.GEMINI_API_KEY, '');
  assert.equal(backend.INITIALIZE_TEST_DATABASE, 'false');
  assert.equal(
    parseEnv(snapshots[2]).NEXT_PUBLIC_PUBLIC_ORIGIN,
    'http://127.0.0.1:5175',
  );
  assert.equal(
    parseEnv(snapshots[3]).NEXT_PUBLIC_GESTION_ORIGIN,
    'http://127.0.0.1:5174',
  );
  assert.ok(!(first.stdout + first.stderr).includes(compose.POSTGRES_PASSWORD));
  assert.equal(setup(dir).status, 0);
  assert.ok(
    generated.every((path, index) => read(dir, path) === snapshots[index]),
  );
});

test('reutiliza un .env local personalizado y codifica caracteres reservados', (t) => {
  const dir = fixture(t);
  const password = randomBytes(12).toString('hex') + '@:#/%$';
  const original = `POSTGRES_USER=dev_local\nPOSTGRES_DB=otra_base\nPOSTGRES_PORT=5544\nPOSTGRES_PASSWORD='${password}'\n`;
  put(dir, '.env', original);
  const result = setup(dir);
  assert.equal(result.status, 0, result.stderr);
  const url = new URL(parseEnv(read(dir, 'services/.env')).DATABASE_URL);
  assert.ok(url.password === encodeURIComponent(password));
  assert.equal(url.username, 'dev_local');
  assert.equal(url.port, '5544');
  assert.equal(url.pathname, '/otra_base');
  assert.ok(read(dir, '.env') === original);
  assert.ok(!(result.stdout + result.stderr).includes(password));
});

test('conserva un backend existente y los perfiles alternativos de Next.js', (t) => {
  const dir = fixture(t);
  const backend = 'ENVIRONMENT=development\n# Perfil SQLite local\n';
  const frontend = 'NEXT_PUBLIC_PUBLIC_ORIGIN=http://127.0.0.1:6000\n';
  put(dir, 'services/.env', backend);
  put(dir, 'apps/gestion/.env.development.local', frontend);
  put(dir, 'apps/publica/.env.local', 'PUBLIC_ORIGIN=http://127.0.0.1:6000\n');
  const result = setup(dir);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Falta .env de Compose/);
  assert.equal(existsSync(join(dir, '.env')), false);
  assert.equal(existsSync(join(dir, 'apps/gestion/.env.local')), false);
  assert.equal(read(dir, 'apps/gestion/.env.development.local'), frontend);
  assert.equal(read(dir, 'services/.env'), backend);
  assert.equal(
    read(dir, 'apps/publica/.env.local'),
    'PUBLIC_ORIGIN=http://127.0.0.1:6000\n',
  );
});

test('avisa ante variables de Compose incompletas o ambiguas y deja pendiente el backend', (t) => {
  const dir = fixture(t);
  for (const contents of [
    'POSTGRES_PASSWORD=\n',
    'POSTGRES_PASSWORD=\nPOSTGRES_PASSWORD=\n',
    'POSTGRES_PASSWORD=abc#def\n',
    'POSTGRES_PASSWORD=${APP_PASSWORD}\n',
    'POSTGRES_PASSWORD=abc\nPOSTGRES_PORT: 5544\n',
  ]) {
    put(dir, '.env', contents);
    const result = setup(dir);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Revisa/);
    assert.equal(existsSync(join(dir, 'services/.env')), false);
    assert.equal(read(dir, '.env'), contents);
  }
});

test('avisa si las credenciales no coinciden o el proceso anula la configuración', (t) => {
  const dir = fixture(t);
  assert.equal(setup(dir).status, 0);
  const path = 'services/.env';
  const backend = read(dir, path).replace(
    '@127.0.0.1:5433/',
    '@127.0.0.1:5444/',
  );
  put(dir, path, backend);
  const result = setup(dir, { POSTGRES_PORT: '5544' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no coincide/);
  assert.match(result.stderr, /perfil efectivo: POSTGRES_PORT/);
  assert.ok(read(dir, path) === backend);
});

test('conserva la URL de un perfil PostgreSQL externo con TLS', (t) => {
  const dir = fixture(t);
  assert.equal(setup(dir).status, 0);
  const path = 'services/.env';
  const credential = randomBytes(12).toString('hex');
  const profile = `DATABASE_URL=postgresql+psycopg://test_dev:${credential}@testing.example.invalid/zomak?sslmode=require&channel_binding=require\n`;
  put(dir, path, profile);
  const result = setup(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /distinto de Compose local/);
  assert.ok(read(dir, path) === profile);
  assert.ok(!(result.stdout + result.stderr).includes(credential));
});
