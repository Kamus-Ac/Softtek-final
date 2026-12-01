import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient as gestionClient } from '../apps/gestion/src/lib/api-client.ts';
import { createApiClient as publicClient } from '../apps/publica/src/lib/api-client.ts';

for (const [name, createApiClient] of [
  ['gestión', gestionClient],
  ['pública', publicClient],
]) {
  test(`${name}: envía la sesión vigente y el cuerpo JSON`, async (t) => {
    let session = { accessToken: 'primera-sesion' };
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ ok: true }));
    });
    const { request, post } = createApiClient({ getSession: () => session });
    assert.deepEqual(await post('/test', { value: 42 }), { ok: true });
    assert.equal(
      calls[0].options.headers.get('authorization'),
      'Bearer primera-sesion',
    );
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.body, '{"value":42}');
    session = null;
    await request('/public/test', { headers: { 'x-test': 'header' } });
    assert.equal(calls[1].options.headers.get('authorization'), null);
    assert.equal(calls[1].options.headers.get('x-test'), 'header');
  });

  test(`${name}: comunica errores y avisa cuando vence una sesión`, async (t) => {
    let expired = 0;
    const { request } = createApiClient({
      getSession: () => ({ accessToken: 'caducada' }),
      onUnauthorized: () => expired++,
    });
    t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(JSON.stringify({ error: 'Sesión expirada' }), {
          status: 401,
        }),
    );
    await assert.rejects(request('/private'), /Sesión expirada/);
    assert.equal(expired, 1);
  });

  test(`${name}: un fallo de red produce un error comprensible`, async (t) => {
    const { request } = createApiClient({ getSession: () => null });
    t.mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await assert.rejects(request('/test'), /No se puede conectar con la API/);
  });
}
