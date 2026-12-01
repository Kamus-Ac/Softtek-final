import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const json = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
test('tres proyectos independientes, sin carpeta beta ni backend Node', () => {
  assert.equal(existsSync(resolve(root, 'beta')), false);
  assert.equal(existsSync(resolve(root, 'services/api/package.json')), false);
  assert.ok(existsSync(resolve(root, 'services/pyproject.toml')));
  assert.ok(existsSync(resolve(root, 'services/uv.lock')));
  for (const app of ['gestion', 'publica']) {
    const pkg = json('apps/' + app + '/package.json');
    assert.ok(pkg.dependencies.next);
    assert.ok(pkg.dependencies.react);
    assert.equal(pkg.devDependencies.vite, undefined);
    assert.equal(
      json('apps/' + app + '/tsconfig.json').compilerOptions.strict,
      true,
    );
    for (const path of [
      'src/app/page.tsx',
      'src/app/layout.tsx',
      'src/features',
      'src/components',
      'src/lib',
      'src/types',
      'src/styles/globals.css',
    ]) {
      assert.ok(existsSync(resolve(root, 'apps', app, path)), app + '/' + path);
    }
  }
});
test('planes y guías centralizados en docs; un único README en la raíz', () => {
  assert.deepEqual(
    readdirSync(root).filter((name) => name.endsWith('.md')),
    ['README.md'],
  );
  for (const guide of [
    'README.md',
    'gestion.md',
    'publica.md',
    'services.md',
    'plan-equipo.md',
    'plan-desarrollo.md',
    'beta.md',
  ]) {
    assert.ok(existsSync(resolve(root, 'docs', guide)), guide);
  }
});
test('se conservan los contratos del equipo y los 25 fotogramas', () => {
  assert.ok(existsSync(resolve(root, 'contracts/build_contracts.py')));
  assert.ok(existsSync(resolve(root, 'contracts/test_contracts.py')));
  assert.equal(
    readdirSync(resolve(root, 'simulacion.1/simulacion')).filter((name) =>
      /^\d+\.jpg$/.test(name),
    ).length,
    25,
  );
});
