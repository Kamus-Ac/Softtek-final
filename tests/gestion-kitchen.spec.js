import { test, expect } from '@playwright/test';
import { openAccount } from './workspace-navigation.js';
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
async function nav(page, label) {
  const menu = page.getByRole('button', { name: 'Abrir menú', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: label, exact: true })
    .click();
}
let setupAccessToken;
async function setup(request) {
  // Reuse only the fixture session; every browser still exercises its own login.
  if (!setupAccessToken) {
    const response = await request.post(API + '/api/auth/login', {
      data: { email: 'plataforma@demo.local', password: 'demo1234' },
    });
    expect(response.ok()).toBe(true);
    setupAccessToken = (await response.json()).accessToken;
  }
  const headers = { authorization: 'Bearer ' + setupAccessToken };
  const slug = 'cocina-qa-' + crypto.randomUUID().slice(0, 8);
  const r = await (
    await request.post(API + '/api/restaurants', {
      headers,
      data: { name: 'Cocina QA', slug, city: 'Puebla' },
    })
  ).json();
  const base = API + '/api/restaurants/' + r.id;
  const table = await (
    await request.post(base + '/tables', {
      headers,
      data: { label: 'Mesa Cocina', seats: 4 },
    })
  ).json();
  const product = await (
    await request.post(base + '/products', {
      headers,
      data: {
        name: 'Platillo Cocina QA',
        category: 'Pruebas',
        description: 'Prueba aislada',
        priceCents: 12000,
        active: true,
      },
    })
  ).json();
  return { r, headers, base, table, product };
}
async function login(page, ctx, email = 'plataforma@demo.local') {
  await page.goto(GESTION + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Abrir menú', exact: true });
  if (await menu.isVisible()) await menu.click();
  const restaurant = page.getByRole('combobox', {
    name: 'Restaurante',
    exact: true,
  });
  if (await restaurant.count()) await restaurant.selectOption(ctx.r.id);
}
async function create(request, ctx) {
  const response = await request.post(ctx.base + '/orders', {
    headers: ctx.headers,
    data: {
      tableId: ctx.table.id,
      notes: 'Separar las preparaciones',
      items: [{ productId: ctx.product.id, quantity: 2, notes: 'Sin cebolla' }],
    },
  });
  expect(response.status()).toBe(201);
  return response.json();
}
test('ficha declarada en Menú conserva notas y alérgenos vendidos en Cocina', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  await login(page, ctx);
  await nav(page, 'Menú');
  await page
    .getByRole('button', { name: 'Ficha de Cocina', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Declaración de alérgenos revisada', { exact: true })
    .check();
  await dialog
    .getByLabel('Alérgenos declarados, separados por coma')
    .fill('Leche, Trigo');
  await dialog
    .getByLabel('Estación de preparación', { exact: true })
    .fill('Caliente');
  await dialog
    .getByLabel('Preparación estimada en minutos', { exact: true })
    .fill('12');
  await dialog.getByRole('button', { name: 'Guardar ficha de Cocina' }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await create(request, ctx);
  await request.put(
    ctx.base + '/products/' + ctx.product.id + '/kitchen-profile',
    {
      headers: ctx.headers,
      data: {
        expectedRevision: 1,
        allergens: ['Soya'],
        stationLabel: 'Fría',
        estimatedMinutes: 5,
      },
    },
  );
  await nav(page, 'Cocina');
  const ticket = page.locator('.kitchen-ticket');
  await expect(ticket).toContainText('Leche, Trigo');
  await expect(ticket).toContainText('Sin cebolla');
  await expect(ticket).toContainText('Separar las preparaciones');
  await expect(ticket).toContainText('Caliente');
  await expect(ticket).not.toContainText('Soya');
  await ticket.getByRole('button', { name: 'Preparar', exact: true }).click();
  await expect(page.locator('.kitchen-preparing .kitchen-ticket')).toHaveCount(
    1,
  );
  await ticket
    .getByRole('button', { name: 'Listo para entregar', exact: true })
    .click();
  await expect(page.locator('.kitchen-ready .kitchen-ticket')).toHaveCount(1);
  await ticket
    .getByRole('button', { name: 'Marcar entregado', exact: true })
    .click();
  await expect(ticket).toHaveCount(0);
  const orders = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(orders).toHaveLength(1);
  expect(orders[0].items).toEqual(saved.items);
  expect(orders[0].status).toBe('served');
});
async function moveUnits(page, preparation, action, quantity) {
  await preparation.getByRole('button', { name: action, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Unidades a mover', { exact: true })
    .fill(String(quantity));
  await dialog
    .getByRole('button', { name: 'Confirmar movimiento', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
}

test('platillos y extras cambian de estación y se entregan por unidades sin duplicar la cuenta', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  expect(
    (
      await request.put(ctx.base + '/products/' + ctx.product.id + '/options', {
        headers: ctx.headers,
        data: {
          expectedRevision: 0,
          groups: [
            {
              id: 'extras',
              name: 'Extras',
              kind: 'extra',
              minSelections: 0,
              maxSelections: 1,
              choices: [
                { id: 'cheese', name: 'Queso extra', priceDeltaCents: 2000 },
              ],
            },
          ],
        },
      })
    ).ok(),
  ).toBe(true);
  const saved = await (
    await request.post(ctx.base + '/orders', {
      headers: ctx.headers,
      data: {
        tableId: ctx.table.id,
        items: [
          {
            productId: ctx.product.id,
            quantity: 2,
            choices: ['cheese'],
            notes: 'Preparaciones independientes',
          },
        ],
      },
    })
  ).json();
  await login(page, ctx);
  await nav(page, 'Cocina');
  const ticket = page.locator('.kitchen-ticket');
  const dish = ticket.locator('[data-component="base"]');
  const extra = ticket.locator('[data-component="extra-cheese"]');
  await expect(extra).toContainText('Queso extra');
  await extra
    .getByRole('button', { name: 'Cambiar estación', exact: true })
    .click();
  const assignment = page.getByRole('dialog');
  await assignment.getByLabel('Nueva estación', { exact: true }).fill('Barra');
  await assignment
    .getByLabel('Motivo del cambio de estación', { exact: true })
    .fill('Extra preparado por otra estación');
  await assignment
    .getByRole('button', { name: 'Confirmar movimiento', exact: true })
    .click();
  await expect(assignment).toHaveCount(0);
  await page.getByLabel('Estación', { exact: true }).selectOption('Barra');
  await expect(ticket.locator('.production-lines > li')).toHaveCount(1);
  await expect(
    ticket.getByRole('button', { name: 'Preparar', exact: true }),
  ).toBeDisabled();
  await page.getByLabel('Estación', { exact: true }).selectOption('');
  await moveUnits(page, dish, 'Preparar unidades', 1);
  await moveUnits(page, dish, 'Marcar unidades listas', 1);
  await moveUnits(page, dish, 'Entregar unidades', 1);
  let current = (
    await (
      await request.get(ctx.base + '/orders', { headers: ctx.headers })
    ).json()
  )[0];
  expect(current.status).toBe('preparing');
  expect(current.production.served).toBe(1);
  expect(
    (
      await request.post(ctx.base + '/tables/' + ctx.table.id + '/checkout', {
        headers: ctx.headers,
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.patch(ctx.base + '/orders/' + current.id, {
        headers: ctx.headers,
        data: { expectedRevision: current.revision, status: 'ready' },
      })
    ).ok(),
  ).toBe(true);
  await page
    .getByRole('button', { name: 'Actualizar Cocina', exact: true })
    .click();
  await moveUnits(page, extra, 'Entregar unidades', 1);
  await moveUnits(page, dish, 'Entregar unidades', 1);
  await moveUnits(page, extra, 'Entregar unidades', 1);
  await expect(ticket).toHaveCount(0);
  current = (
    await (
      await request.get(ctx.base + '/orders', { headers: ctx.headers })
    ).json()
  )[0];
  expect(current.items).toEqual(saved.items);
  expect(current.totalCents).toBe(28000);
  expect(current.production.quantity).toBe(4);
  expect(current.production.served).toBe(4);
  const unitHistory = await (
    await request.get(
      ctx.base + '/orders/' + saved.id + '/production-history',
      { headers: ctx.headers },
    )
  ).json();
  expect(
    Object.fromEntries(
      unitHistory
        .filter((entry) => entry.action === 'bulk-ready')
        .map((entry) => [entry.componentId, entry.quantity]),
    ),
  ).toEqual({ base: 1, 'extra-cheese': 2 });
  const bill = await (
    await request.get(
      ctx.base + '/floor-visits/' + saved.visitId + '/accounts',
      { headers: ctx.headers },
    )
  ).json();
  expect(bill.totalCents).toBe(28000);
  expect(bill.lines[0].quantity).toBe(2);
  expect(
    (
      await request.post(ctx.base + '/tables/' + ctx.table.id + '/checkout', {
        headers: ctx.headers,
      })
    ).status(),
  ).toBe(200);
});

test('una respuesta perdida por unidad conserva la intención y no prepara dos veces', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 900 });
  const ctx = await setup(request);
  const saved = await create(request, ctx);
  await login(page, ctx);
  await nav(page, 'Cocina');
  let dropped = false;
  await page.route('**/orders/' + saved.id + '/production/*', async (route) => {
    if (!dropped && route.request().method() === 'POST') {
      dropped = true;
      await route.fetch();
      await route.abort('failed');
    } else await route.continue();
  });
  const dish = page.locator('[data-component="base"]');
  await dish
    .getByRole('button', { name: 'Preparar unidades', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Unidades a mover', { exact: true }).fill('1');
  await dialog
    .getByLabel('Nota del movimiento (opcional)', { exact: true })
    .fill('Primera unidad');
  await dialog
    .getByRole('button', { name: 'Confirmar movimiento', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText('Consulta el ticket');
  await expect(
    dialog.getByLabel('Unidades a mover', { exact: true }),
  ).toHaveValue('1');
  await expect(
    dialog.getByLabel('Nota del movimiento (opcional)', { exact: true }),
  ).toHaveValue('Primera unidad');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await dialog.screenshot({
    path: test.info().outputPath('produccion-conflicto-360.png'),
  });
  await dialog
    .getByRole('button', { name: 'Confirmar movimiento', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText('El pedido cambió');
  await dialog
    .getByRole('button', { name: 'Cerrar movimiento', exact: true })
    .click();
  const rows = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(rows[0].production.preparing).toBe(1);
  expect(rows[0].production.pending).toBe(1);
  expect(rows[0].items).toEqual(saved.items);
  const history = await (
    await request.get(
      ctx.base + '/orders/' + saved.id + '/production-history',
      { headers: ctx.headers },
    )
  ).json();
  expect(history).toHaveLength(1);
  await page.getByText('Historial de preparaciones', { exact: true }).click();
  await expect(page.locator('.production-history')).toContainText(
    'Primera unidad',
  );
  await expect(page.locator('.production-history')).toContainText(
    'Antes: 2 pendientes',
  );
});

test('Cocina no entrega unidades y Servicio no prepara ni cambia estaciones', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  let saved = await create(request, ctx);
  for (const status of ['preparing', 'ready']) {
    const changed = await request.patch(ctx.base + '/orders/' + saved.id, {
      headers: ctx.headers,
      data: { status, expectedRevision: saved.revision },
    });
    expect(changed.ok()).toBe(true);
    saved = await changed.json();
  }
  const accounts = {};
  for (const role of ['cocina', 'mesero']) {
    const email = role + '-' + ctx.r.slug + '@qa.test';
    accounts[role] = email;
    expect(
      (
        await request.post(ctx.base + '/users', {
          headers: ctx.headers,
          data: { name: 'QA ' + role, email, password: 'demo1234', role },
        })
      ).status(),
    ).toBe(201);
  }
  await login(page, ctx, accounts.cocina);
  await nav(page, 'Cocina');
  await expect(page.locator('.production-tracker')).toContainText(
    'Listas para entregar: 2',
  );
  await expect(
    page.getByRole('button', { name: 'Entregar unidades', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Cancelar pedido', exact: true }),
  ).toHaveCount(0);
  await (
    await openAccount(page)
  )
    .getByRole('button', { name: 'Cerrar sesión', exact: true })
    .click();
  await login(page, ctx, accounts.mesero);
  await nav(page, 'Pedidos');
  await expect(
    page.getByRole('button', { name: 'Entregar unidades', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Preparar unidades', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Cambiar estación', exact: true }),
  ).toHaveCount(0);
});

test('tiempos registrados conservan referencia vendida y gerencia corrige una entrega', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  expect(
    (
      await request.put(
        ctx.base + '/products/' + ctx.product.id + '/kitchen-profile',
        {
          headers: ctx.headers,
          data: {
            expectedRevision: 0,
            allergens: null,
            stationLabel: 'Caliente',
            estimatedMinutes: 12,
          },
        },
      )
    ).ok(),
  ).toBe(true);
  const saved = await create(request, ctx);
  await request.put(
    ctx.base + '/products/' + ctx.product.id + '/kitchen-profile',
    {
      headers: ctx.headers,
      data: {
        expectedRevision: 1,
        allergens: null,
        stationLabel: 'Caliente',
        estimatedMinutes: 5,
      },
    },
  );
  await login(page, ctx);
  await nav(page, 'Cocina');
  const ticket = page.locator('.kitchen-board .kitchen-ticket');
  await expect(page.locator('.kitchen-clock')).toContainText(
    'Reloj sincronizado:',
  );
  await expect(ticket).toContainText(
    'Referencia del platillo completo: 12 min',
  );
  await expect(ticket).toContainText('Sin inicio registrado');
  await ticket.getByRole('button', { name: 'Preparar', exact: true }).click();
  await expect(ticket).toContainText('Transcurrido desde inicio:');
  await expect(ticket).not.toContainText('Sin inicio registrado');
  await ticket
    .getByRole('button', { name: 'Listo para entregar', exact: true })
    .click();
  await expect(ticket).toContainText('Inicio a todas listas:');
  await ticket
    .getByRole('button', { name: 'Marcar entregado', exact: true })
    .click();
  await expect(ticket).toHaveCount(0);
  await page.getByText('Revisar tickets entregados', { exact: true }).click();
  const delivered = page.locator('.kitchen-delivered-ticket');
  await expect(delivered).toContainText('Entrega completa registrada:');
  await delivered
    .getByRole('button', { name: 'Corregir registro', exact: true })
    .click();
  const correction = page.getByRole('dialog');
  await expect(
    correction.getByRole('button', {
      name: 'Confirmar movimiento',
      exact: true,
    }),
  ).toBeDisabled();
  await correction
    .getByLabel('Estado marcado por error', { exact: true })
    .selectOption('served');
  await correction.getByLabel('Unidades a mover', { exact: true }).fill('1');
  await correction
    .getByLabel('Motivo de corrección', { exact: true })
    .fill('Se marcó una unidad por error');
  await correction
    .getByRole('button', { name: 'Confirmar movimiento', exact: true })
    .click();
  await expect(correction).toHaveCount(0);
  await expect(page.locator('.kitchen-ready .kitchen-ticket')).toHaveCount(1);
  const row = (
    await (
      await request.get(ctx.base + '/orders', { headers: ctx.headers })
    ).json()
  )[0];
  expect(row.production.served).toBe(1);
  expect(row.production.ready).toBe(1);
  expect(row.production.lines[0].servedAt).toBeNull();
  expect(row.items).toEqual(saved.items);
  await ticket.getByText('Historial de preparaciones', { exact: true }).click();
  await expect(ticket.locator('.production-history')).toContainText(
    'Se marcó una unidad por error',
  );
});

test('avisos de Cocina requieren activación, no se duplican por consultar y se silencian al salir', async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    window.__kitchenBeeps = 0;
    window.__audioClosed = 0;
    window.AudioContext = class {
      state = 'running';
      currentTime = 0;
      destination = {};
      async resume() {
        this.state = 'running';
      }
      async suspend() {
        this.state = 'suspended';
      }
      async close() {
        this.state = 'closed';
        window.__audioClosed++;
      }
      createGain() {
        return { gain: { value: 0 }, connect() {}, disconnect() {} };
      }
      createOscillator() {
        return {
          frequency: { value: 0 },
          connect() {},
          disconnect() {},
          start() {
            window.__kitchenBeeps++;
          },
          stop() {},
        };
      }
    };
  });
  const ctx = await setup(request);
  let order = await create(request, ctx);
  await login(page, ctx);
  await nav(page, 'Cocina');
  await expect(page.getByText('En vivo', { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'Activar avisos de Cocina', exact: true })
    .click();
  await expect(
    page.getByRole('button', {
      name: 'Silenciar avisos de Cocina',
      exact: true,
    }),
  ).toBeVisible();
  expect(await page.evaluate(() => window.__kitchenBeeps)).toBe(0);
  for (const status of ['preparing', 'ready']) {
    const response = await request.patch(ctx.base + '/orders/' + order.id, {
      headers: ctx.headers,
      data: { status, expectedRevision: order.revision },
    });
    expect(response.ok()).toBe(true);
    order = await response.json();
  }
  await expect.poll(() => page.evaluate(() => window.__kitchenBeeps)).toBe(1);
  const refresh = page.waitForResponse(
    (response) => response.url() === ctx.base + '/orders' && response.ok(),
  );
  await page
    .getByRole('button', { name: 'Actualizar Cocina', exact: true })
    .click();
  await refresh;
  await expect(
    page.getByRole('button', { name: 'Actualizar Cocina', exact: true }),
  ).toBeEnabled();
  expect(await page.evaluate(() => window.__kitchenBeeps)).toBe(1);
  await page
    .getByRole('button', { name: 'Silenciar avisos de Cocina', exact: true })
    .click();
  let next = await create(request, ctx);
  for (const status of ['preparing', 'ready']) {
    const response = await request.patch(ctx.base + '/orders/' + next.id, {
      headers: ctx.headers,
      data: { status, expectedRevision: next.revision },
    });
    expect(response.ok()).toBe(true);
    next = await response.json();
  }
  await expect(page.locator('.kitchen-ready .kitchen-ticket')).toHaveCount(2);
  expect(await page.evaluate(() => window.__kitchenBeeps)).toBe(1);
  await nav(page, 'Pedidos');
  await expect.poll(() => page.evaluate(() => window.__audioClosed)).toBe(1);
  await nav(page, 'Cocina');
  await expect(
    page.getByRole('button', { name: 'Activar avisos de Cocina', exact: true }),
  ).toBeVisible();
});

test('cada estación coloca el ticket según sus unidades y oculta las ya entregadas', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  let order = await (
    await request.post(ctx.base + '/orders', {
      headers: ctx.headers,
      data: {
        tableId: ctx.table.id,
        items: [
          { productId: ctx.product.id, quantity: 1, notes: 'Caliente' },
          { productId: ctx.product.id, quantity: 1, notes: 'Barra' },
        ],
      },
    })
  ).json();
  const sold = order.items;
  for (const [index, stationLabel] of [
    [0, 'Caliente'],
    [1, 'Barra'],
  ]) {
    const response = await request.post(
      ctx.base + '/orders/' + order.id + '/production/' + order.items[index].id,
      {
        headers: ctx.headers,
        data: {
          action: 'station',
          quantity: 1,
          expectedRevision: order.revision,
          stationLabel,
          reason: 'Separar estaciones',
        },
      },
    );
    expect(response.ok()).toBe(true);
    order = await response.json();
  }
  for (const action of ['prepare', 'ready']) {
    const response = await request.post(
      ctx.base + '/orders/' + order.id + '/production/' + order.items[1].id,
      {
        headers: ctx.headers,
        data: { action, quantity: 1, expectedRevision: order.revision },
      },
    );
    expect(response.ok()).toBe(true);
    order = await response.json();
  }
  expect(order.status).toBe('preparing');
  await login(page, ctx);
  await nav(page, 'Cocina');
  await page.getByLabel('Estación', { exact: true }).selectOption('Barra');
  const ticket = page.locator('.kitchen-ticket');
  await expect(page.locator('.kitchen-ready .kitchen-ticket')).toHaveCount(1);
  await expect(
    ticket.getByRole('button', { name: 'Marcar entregado', exact: true }),
  ).toBeDisabled();
  await moveUnits(page, ticket, 'Entregar unidades', 1);
  await expect(ticket).toHaveCount(0);
  await page.getByLabel('Estación', { exact: true }).selectOption('Caliente');
  await expect(page.locator('.kitchen-new .kitchen-ticket')).toHaveCount(1);
  const saved = (
    await (
      await request.get(ctx.base + '/orders', { headers: ctx.headers })
    ).json()
  )[0];
  expect(saved.items).toEqual(sold);
  expect(saved.production.served).toBe(1);
});

test('Mesas abre entrega por unidades cuando solo parte del pedido está lista', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  let order = await create(request, ctx);
  const sold = order.items;
  for (const action of ['prepare', 'ready']) {
    const response = await request.post(
      ctx.base + '/orders/' + order.id + '/production/' + order.items[0].id,
      {
        headers: ctx.headers,
        data: { action, quantity: 1, expectedRevision: order.revision },
      },
    );
    expect(response.ok()).toBe(true);
    order = await response.json();
  }
  await login(page, ctx);
  await nav(page, 'Mesas');
  const next = page.getByRole('region', { name: 'Siguiente acción sugerida' });
  await expect(next).toContainText('Unidades listas para llevar');
  await next
    .getByRole('button', { name: 'Revisar unidades listas', exact: true })
    .click();
  const ticket = page.locator('#entity-' + order.id);
  await expect(ticket).toBeFocused();
  await moveUnits(page, ticket, 'Entregar unidades', 1);
  const saved = (
    await (
      await request.get(ctx.base + '/orders', { headers: ctx.headers })
    ).json()
  )[0];
  expect(saved.status).toBe('preparing');
  expect(saved.production.served).toBe(1);
  expect(saved.items).toEqual(sold);
  expect(saved.totalCents).toBe(24000);
  await nav(page, 'Mesas');
  await expect(next).toContainText('Falta entregar');
  const floor = await (
    await request.get(ctx.base + '/floor-state', { headers: ctx.headers })
  ).json();
  const table = floor.tables.find((row) => row.id === ctx.table.id);
  expect(table.activeVisit.meal).toBeNull();
  expect(table.activeVisit.visual).toBeNull();
});

test('reconectar recupera cambios perdidos al cerrar la intención sin borrar su borrador', async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    window.__kitchenSockets = [];
    window.WebSocket = class extends NativeSocket {
      constructor(...args) {
        super(...args);
        window.__kitchenSockets.push(this);
      }
    };
  });
  const ctx = await setup(request);
  let order = await create(request, ctx);
  await login(page, ctx);
  await nav(page, 'Cocina');
  await expect(page.getByText('En vivo', { exact: true })).toBeVisible();
  await page
    .locator('.kitchen-ticket')
    .getByRole('button', { name: 'Preparar unidades', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Unidades a mover', { exact: true }).fill('2');
  await dialog
    .getByLabel('Nota del movimiento (opcional)', { exact: true })
    .fill('Borrador durante reconexión');
  await page.evaluate(() => window.__kitchenSockets.at(-1).close());
  await expect(page.getByText('Reconectando…', { exact: true })).toBeVisible();
  for (const action of ['prepare', 'ready']) {
    const response = await request.post(
      ctx.base + '/orders/' + order.id + '/production/' + order.items[0].id,
      {
        headers: ctx.headers,
        data: { action, quantity: 1, expectedRevision: order.revision },
      },
    );
    expect(response.ok()).toBe(true);
    order = await response.json();
  }
  await expect(page.getByText('En vivo', { exact: true })).toBeVisible();
  await expect(
    dialog.getByLabel('Unidades a mover', { exact: true }),
  ).toHaveValue('2');
  await expect(
    dialog.getByLabel('Nota del movimiento (opcional)', { exact: true }),
  ).toHaveValue('Borrador durante reconexión');
  await expect(page.locator('.kitchen-ticket')).toContainText('revisión 1');
  await dialog
    .getByRole('button', { name: 'Cerrar movimiento', exact: true })
    .click();
  await expect(page.locator('.kitchen-ticket')).toContainText(
    'revisión ' + order.revision,
  );
  await expect(
    page
      .locator('.kitchen-ticket')
      .getByRole('button', { name: 'Entregar unidades', exact: true }),
  ).toBeEnabled();
  const saved = (
    await (
      await request.get(ctx.base + '/orders', { headers: ctx.headers })
    ).json()
  )[0];
  expect(saved.production.ready).toBe(1);
  expect(saved.production.pending).toBe(1);
});

for (const width of [360, 768, 1440])
  test(
    'tablero de Cocina accesible y adaptable a ' + width + ' px',
    async ({ page, request }) => {
      await page.setViewportSize({ width, height: 1000 });
      const ctx = await setup(request);
      await create(request, ctx);
      await login(page, ctx);
      await nav(page, 'Cocina');
      const ticket = page.locator('.kitchen-ticket');
      await expect(ticket).toContainText('Sin información del catálogo');
      await page.getByLabel('Buscar mesa, platillo o nota').fill('inexistente');
      await expect(ticket).toHaveCount(0);
      await page.getByRole('button', { name: 'Limpiar filtros' }).click();
      await expect(ticket).toHaveCount(1);
      await page
        .getByLabel('Estación', { exact: true })
        .selectOption('Sin estación');
      const prepare = ticket.getByRole('button', {
        name: 'Preparar unidades',
        exact: true,
      });
      await expect(prepare).toBeEnabled();
      await prepare.focus();
      await expect(prepare).toBeFocused();
      expect((await prepare.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.locator('.kitchen-screen').screenshot({
        path: test.info().outputPath('cocina-' + width + '.png'),
      });
    },
  );
