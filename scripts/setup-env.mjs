import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const composeKeys = [
  'POSTGRES_DB',
  'POSTGRES_USER',
  'POSTGRES_PASSWORD',
  'POSTGRES_PORT',
];
const localHosts = ['127.0.0.1', 'localhost'];
const backendPath = 'services/.env';

function read(path) {
  try {
    return readFileSync(resolve(root, path), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function create(path, contents) {
  try {
    writeFileSync(resolve(root, path), contents, { flag: 'wx', mode: 0o600 });
    console.log(`Creado ${path}.`);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log(`Conservado ${path}.`);
  }
}

function warn(message) {
  console.error(message);
  process.exitCode = 1;
}

function duplicated(contents, key) {
  return (
    [...contents.matchAll(new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`, 'gm'))]
      .length > 1
  );
}

function postgresConfig(contents, defaults) {
  const values = { ...defaults };
  for (const key of composeKeys) {
    const pattern = new RegExp(
      `^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*([=:])([^\\r\\n]*)`,
      'gm',
    );
    const assignments = [...contents.matchAll(pattern)];
    if (assignments.length === 0) continue;
    const [line, separator, raw] = assignments[0];
    const literal = raw.trim();
    const quoted = /^(?:"[^"]*"|'[^']*')(?:[ \t]+#.*)?$/.test(literal);
    const plain = /^[^"'\x60#]*?(?:[ \t]+#.*)?$/.test(literal);
    const value = parseEnv(line)[key];
    if (
      assignments.length > 1 ||
      separator !== '=' ||
      (!quoted && !plain) ||
      /[\\\r\n\x00]/.test(value) ||
      (!literal.startsWith("'") && value?.includes('$'))
    ) {
      warn(
        `Revisa ${key} en .env de la raíz. Usa un valor literal de una línea y una sola definición.`,
      );
      return;
    }
    values[key] = value || defaults[key];
  }
  if (
    !values.POSTGRES_PASSWORD?.trim() ||
    !/^[1-9]\d{0,4}$/.test(values.POSTGRES_PORT) ||
    Number(values.POSTGRES_PORT) > 65535
  ) {
    warn(
      'Revisa .env de la raíz: Compose requiere una contraseña literal, un puerto válido y valores sin duplicados.',
    );
    return;
  }
  return values;
}

function checkBackend(contents, postgres) {
  const settings = parseEnv(contents);
  if (
    (settings.ENVIRONMENT && settings.ENVIRONMENT !== 'development') ||
    ['INITIALIZE_TEST_DATABASE', 'ZOMAK_AI_ENABLED'].some(
      (key) =>
        settings[key] !== undefined &&
        !/^(false|0|no|off)$/i.test(settings[key]),
    )
  ) {
    warn(
      'services/.env usa un perfil distinto del desarrollo local predeterminado. Revisa el entorno, la inicialización y la IA antes de arrancar.',
    );
  }
  if (duplicated(contents, 'DATABASE_URL')) {
    warn(
      'services/.env contiene más de una DATABASE_URL activa. Revisa cuál corresponde al entorno.',
    );
    return;
  }
  if (
    settings.DATABASE_URL === undefined ||
    settings.DATABASE_URL.startsWith('sqlite:')
  ) {
    console.log(
      'Backend conservado con SQLite. Compose es independiente en este perfil.',
    );
    return;
  }

  const url = URL.parse(settings.DATABASE_URL);
  if (
    !url?.hostname ||
    !url.pathname.slice(1) ||
    !['postgresql+psycopg:', 'postgresql:', 'postgres:'].includes(url.protocol)
  ) {
    warn(
      'Revisa DATABASE_URL en services/.env. La configuración existente se conservó.',
    );
    return;
  }
  if (!localHosts.includes(url.hostname)) {
    console.log(
      'Backend conservado con un destino PostgreSQL distinto de Compose local. Verifica el destino antes de arrancar.',
    );
    return;
  }
  if (
    [
      'host',
      'hostaddr',
      'port',
      'dbname',
      'user',
      'password',
      'service',
      'passfile',
    ].some((key) => url.searchParams.has(key))
  ) {
    warn(
      'DATABASE_URL tiene opciones que pueden cambiar el destino o la autenticación. Revisa el perfil local manualmente.',
    );
    return;
  }
  try {
    if (
      postgres &&
      (decodeURIComponent(url.username) !== postgres.POSTGRES_USER ||
        decodeURIComponent(url.password) !== postgres.POSTGRES_PASSWORD ||
        decodeURIComponent(url.pathname.slice(1)) !== postgres.POSTGRES_DB ||
        (url.port || '5432') !== postgres.POSTGRES_PORT)
    ) {
      warn(
        'La conexión PostgreSQL local de services/.env no coincide con .env de Compose. Revisa usuario, contraseña, base y puerto.',
      );
    }
  } catch {
    warn('Revisa la codificación de DATABASE_URL en services/.env.');
  }
}

function prepareDatabase() {
  const template = read('.env.example');
  const backendTemplate = read('services/.env.example');
  let compose = read('.env');
  let backend = read(backendPath);
  if (compose === undefined && backend !== undefined) {
    warn(
      'Falta .env de Compose y ya existe services/.env. Si usas PostgreSQL local, recupera los datos del volumen existente antes de crear .env.',
    );
    checkBackend(backend);
    return;
  }
  if (compose === undefined) {
    create(
      '.env',
      template.replace(
        /^POSTGRES_PASSWORD=$/m,
        `POSTGRES_PASSWORD=${randomBytes(32).toString('base64url')}`,
      ),
    );
    compose = read('.env');
  } else {
    console.log('Conservado .env.');
  }

  const postgres = postgresConfig(compose, parseEnv(template));
  if (backend === undefined && postgres) {
    const user = encodeURIComponent(postgres.POSTGRES_USER);
    const password = encodeURIComponent(postgres.POSTGRES_PASSWORD);
    const database = encodeURIComponent(postgres.POSTGRES_DB);
    const url = `postgresql+psycopg://${user}:${password}@127.0.0.1:${postgres.POSTGRES_PORT}/${database}`;
    create(
      backendPath,
      backendTemplate.replace(
        /^# DATABASE_URL=.+@127\.0\.0\.1:[^\r\n]+/m,
        () => `DATABASE_URL=${url}`,
      ),
    );
    backend = read(backendPath);
  } else if (backend !== undefined) {
    console.log(`Conservado ${backendPath}.`);
  }
  if (backend !== undefined) checkBackend(backend, postgres);

  const overrides = [
    ...composeKeys.filter(
      (key) =>
        process.env[key] !== undefined && process.env[key] !== postgres?.[key],
    ),
    ...[
      'COMPOSE_FILE',
      'COMPOSE_ENV_FILES',
      'COMPOSE_DISABLE_ENV_FILE',
      'DATABASE_URL',
      'ENVIRONMENT',
      'INITIALIZE_TEST_DATABASE',
      'ZOMAK_AI_ENABLED',
    ].filter((key) => process.env[key] !== undefined),
  ];
  if (overrides.length)
    warn(
      `Revisa las variables del proceso que pueden cambiar el perfil efectivo: ${overrides.join(', ')}.`,
    );
}

try {
  prepareDatabase();
  for (const app of ['apps/gestion', 'apps/publica']) {
    const profiles = readdirSync(resolve(root, app));
    if (profiles.includes('.env.local')) {
      console.log(`Conservado ${app}/.env.local.`);
    } else if (
      profiles.some((name) =>
        /^\.env(?:\.(?:development|production)(?:\.local)?)?$/.test(name),
      )
    ) {
      console.log(
        `Conservado el perfil de entorno existente en ${app}. Revisa sus URLs antes de arrancar.`,
      );
    } else {
      create(`${app}/.env.local`, read(`${app}/.env.example`));
    }
  }
} catch {
  warn(
    'No se completó setup:env. Revisa que existan las plantillas y que la carpeta permita crear archivos nuevos.',
  );
}
