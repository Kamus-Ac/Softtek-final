import { test, expect } from '@playwright/test';

test('un envío confirmado con respuesta perdida se recupera sin duplicarlo', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request, false);
  await login(page, ctx);
  let sent = null;
  await page.route(
    '**/api/restaurants/' + ctx.r.id + '/orders',
    async (route) => {
      if (route.request().method() === 'POST' && !sent) {
        sent = route.request().postDataJSON();
        await route.fetch();
        await route.abort('failed');
      } else await route.continue();
    },
  );
  await page
    .getByRole('button', { name: 'Añadir Tacos QA', exact: true })
    .click();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText(
    'Envío confirmado',
  );
  await expect(
    page.getByRole('button', { name: 'Guardar', exact: true }),
  ).toBeDisabled();
  expect(sent.clientRequestId).toMatch(/^[a-f0-9-]{36}$/);
  const replay = await request.post(ctx.base + '/orders', {
    headers: ctx.headers,
    data: sent,
  });
  expect(replay.status()).toBe(201);
  expect((await replay.json()).replayed).toBe(true);
  const orders = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(orders).toHaveLength(1);
  await page
    .getByRole('button', { name: 'Ver pedido registrado', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.order-card')).toHaveCount(1);
  const filters = page.getByRole('group', {
    name: 'Filtrar pedidos por estado',
  });
  await filters.getByRole('button', { name: 'Cerrados', exact: true }).click();
  await expect(
    page.getByText('No hay pedidos que coincidan con los filtros.'),
  ).toBeVisible();
  await filters.getByRole('button', { name: 'En curso', exact: true }).click();
  await page.getByLabel('Buscar pedidos').fill('mésa');
  await expect(page.locator('.order-card')).toHaveCount(1);
  await page.getByLabel('Buscar pedidos').fill('sin-coincidencias');
  await expect(page.locator('.order-card')).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Limpiar filtros', exact: true })
    .click();
  await expect(page.locator('.order-card')).toHaveCount(1);
  await page.getByText('Historial del pedido', { exact: true }).click();
  await expect(page.locator('.order-history')).toContainText(
    'Administrador plataforma',
  );
  const history = await (
    await request.get(ctx.base + '/orders/' + orders[0].id + '/history', {
      headers: ctx.headers,
    })
  ).json();
  expect(history.events).toHaveLength(1);
});

test('una revisión obsoleta no cancela el cambio de otra sesión', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request, false);
  await login(page, ctx);
  await page
    .getByRole('button', { name: 'Añadir Tacos QA', exact: true })
    .click();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const before = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  let frozen = true;
  await page.route(
    '**/api/restaurants/' + ctx.r.id + '/orders',
    async (route) => {
      if (route.request().method() === 'GET' && frozen)
        await route.fulfill({ json: before });
      else await route.continue();
    },
  );
  await nav(page, 'Cocina');
  await expect(
    page.getByRole('button', { name: 'Preparar', exact: true }),
  ).toBeVisible();
  const email = 'cocina-' + ctx.r.slug + '@qa.test';
  const member = await request.post(ctx.base + '/users', {
    headers: ctx.headers,
    data: {
      name: 'Cocina simultánea',
      email,
      password: 'testpass123',
      role: 'cocina',
    },
  });
  expect(member.status()).toBe(201);
  const session = await (
    await request.post(API + '/api/auth/login', {
      data: { email, password: 'testpass123' },
    })
  ).json();
  const changed = await request.patch(ctx.base + '/orders/' + before[0].id, {
    headers: { authorization: 'Bearer ' + session.accessToken },
    data: { status: 'preparing', expectedRevision: before[0].revision },
  });
  expect(changed.status()).toBe(200);
  await page
    .getByRole('button', { name: 'Cancelar pedido', exact: true })
    .click();
  const cancelDialog = page.getByRole('dialog');
  await cancelDialog
    .getByLabel('Motivo de cancelación', { exact: true })
    .fill('Intención anterior');
  await cancelDialog
    .getByRole('button', { name: 'Confirmar cancelación', exact: true })
    .click();
  await expect(cancelDialog.getByRole('alert')).toContainText(
    'El pedido cambió',
  );
  await expect(
    cancelDialog.getByLabel('Motivo de cancelación', { exact: true }),
  ).toHaveValue('Intención anterior');
  await cancelDialog
    .getByRole('button', { name: 'Cerrar cancelación', exact: true })
    .click();
  const current = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(current[0].status).toBe('preparing');
  expect(current[0].revision).toBe(2);
  frozen = false;
  await nav(page, 'Pedidos');
  await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Listo para entregar', exact: true }),
  ).toBeVisible();
  await page.getByText('Historial del pedido', { exact: true }).click();
  await expect(page.locator('.order-history')).toContainText(
    'Cocina simultánea',
  );
  await expect(page.locator('.order-history')).toContainText(
    'Nuevo a Preparando',
  );
});

test('un catálogo tardío no abre un pedido en el restaurante que se seleccionó después', async ({
  page,
  request,
}) => {
  const old = await prepare(request, false),
    next = await prepare(request, false);
  await login(page, old);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  let release, started, finished;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const pending = new Promise((resolve) => {
    started = resolve;
  });
  const done = new Promise((resolve) => {
    finished = resolve;
  });
  await page.route(
    '**/api/restaurants/' + old.r.id + '/ordering-menu',
    async (route) => {
      const response = await route.fetch();
      started();
      await gate;
      await route.fulfill({ response }).catch(() => {});
      finished();
    },
  );
  await page.getByRole('button', { name: '+ Pedido', exact: true }).click();
  await pending;
  await openMenu(page);
  await page
    .getByRole('combobox', { name: 'Restaurante', exact: true })
    .selectOption(next.r.id);
  release();
  await done;
  await expect(
    page.getByRole('main', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await nav(page, 'Pedidos');
  await page.getByRole('button', { name: '+ Pedido', exact: true }).click();
  await page
    .getByRole('button', { name: 'Añadir Tacos QA', exact: true })
    .click();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    await (
      await request.get(old.base + '/orders', { headers: old.headers })
    ).json(),
  ).toEqual([]);
  const saved = await (
    await request.get(next.base + '/orders', { headers: next.headers })
  ).json();
  expect(saved).toHaveLength(1);
  expect(saved[0].items[0].productId).toBe(next.product.id);
});
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const options = {
  expectedRevision: 0,
  groups: [
    {
      id: 'size',
      name: 'Tamaño',
      kind: 'variant',
      minSelections: 1,
      maxSelections: 1,
      choices: [
        { id: 'normal', name: 'Normal', priceDeltaCents: 0 },
        { id: 'large', name: 'Grande', priceDeltaCents: 2500 },
      ],
    },
    {
      id: 'extras',
      name: 'Extras',
      kind: 'extra',
      minSelections: 0,
      maxSelections: 1,
      choices: [{ id: 'cheese', name: 'Queso', priceDeltaCents: 1000 }],
    },
  ],
};
let setupAccessToken;
async function fixtureHeaders(request) {
  if (!setupAccessToken) {
    const response = await request.post(API + '/api/auth/login', {
      data: { email: 'plataforma@demo.local', password: 'demo1234' },
    });
    expect(response.ok()).toBe(true);
    setupAccessToken = (await response.json()).accessToken;
  }
  return { authorization: 'Bearer ' + setupAccessToken };
}

async function prepare(request, configured = true) {
  const headers = await fixtureHeaders(request);
  const slug = 'pedidos-qa-' + crypto.randomUUID().slice(0, 8);
  const r = await (
    await request.post(API + '/api/restaurants', {
      headers,
      data: { name: 'Pedidos QA ' + slug, slug, city: 'Puebla' },
    })
  ).json();
  const base = API + '/api/restaurants/' + r.id;
  const table = await (
    await request.post(base + '/tables', {
      headers,
      data: { label: 'Mesa QA', seats: 4 },
    })
  ).json();
  const product = await (
    await request.post(base + '/products', {
      headers,
      data: {
        name: 'Tacos QA',
        category: 'Pruebas',
        description: 'Platillo para pruebas aisladas',
        priceCents: 12000,
        active: true,
      },
    })
  ).json();
  if (configured)
    expect(
      (
        await request.put(base + '/products/' + product.id + '/options', {
          headers,
          data: options,
        })
      ).ok(),
    ).toBe(true);
  return { headers, base, r, table, product };
}
async function openMenu(page) {
  const button = page.getByRole('button', { name: 'Abrir menú', exact: true });
  if (await button.isVisible()) await button.click();
}
async function nav(page, name) {
  await openMenu(page);
  await page
    .getByRole('navigation')
    .getByRole('button', { name, exact: true })
    .click();
}
async function login(page, ctx) {
  await page.goto(GESTION + '/acceso');
  await page
    .getByLabel('Correo', { exact: true })
    .fill('plataforma@demo.local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  await openMenu(page);
  await page
    .getByRole('combobox', { name: 'Restaurante', exact: true })
    .selectOption(ctx.r.id);
  await nav(page, 'Pedidos');
  await page.getByRole('button', { name: '+ Pedido', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'Nuevo pedido', exact: true }),
  ).toBeVisible();
}

test('cancelar exige motivo y conserva autor e historial sin duplicar la operación', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request, false);
  const saved = await (
    await request.post(ctx.base + '/orders', {
      headers: ctx.headers,
      data: {
        tableId: ctx.table.id,
        items: [{ productId: ctx.product.id, quantity: 2 }],
      },
    })
  ).json();
  await login(page, ctx);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page
    .getByRole('button', { name: 'Cancelar pedido', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('button', { name: 'Confirmar cancelación', exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel('Motivo de cancelación', { exact: true })
    .fill('Captura duplicada');
  await dialog
    .getByRole('button', { name: 'Confirmar cancelación', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.order-card')).toContainText('Cancelado');
  await page.getByText('Historial del pedido', { exact: true }).click();
  await expect(page.locator('.order-history')).toContainText(
    'Captura duplicada',
  );
  await expect(page.locator('.order-history')).toContainText(
    'Administrador plataforma',
  );
  const rows = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(rows).toHaveLength(1);
  expect(rows[0].revision).toBe(2);
  expect(rows[0].items).toEqual(saved.items);
});

test('abonos mixtos recuperan respuesta perdida, liquidan y registran devolución demo', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request, false);
  const order = await (
    await request.post(ctx.base + '/orders', {
      headers: ctx.headers,
      data: {
        tableId: ctx.table.id,
        items: [{ productId: ctx.product.id, quantity: 2 }],
      },
    })
  ).json();
  const url = ctx.base + '/floor-visits/' + order.visitId + '/accounts';
  await login(page, ctx);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page
    .getByRole('button', { name: 'Organizar cuentas', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  let sent;
  await page.route(
    '**/floor-visits/' + order.visitId + '/accounts/main/payments',
    async (route) => {
      if (!sent) {
        sent = route.request().postDataJSON();
        await route.fetch();
        await route.abort('failed');
      } else await route.continue();
    },
  );
  await dialog
    .getByRole('button', { name: 'Abonar a Cuenta principal', exact: true })
    .click();
  await dialog.getByLabel('Efectivo (pesos)', { exact: true }).fill('40');
  await dialog.getByLabel('Tarjeta (pesos)', { exact: true }).fill('60');
  await dialog
    .getByLabel('Motivo del movimiento', { exact: true })
    .fill('Anticipo mixto solicitado');
  await dialog
    .getByRole('button', { name: 'Registrar abono', exact: true })
    .click();
  await expect(dialog).toContainText(
    'Abonos netos: $100.00 · saldo pendiente: $140.00',
  );
  let view = await (await request.get(url, { headers: ctx.headers })).json();
  expect(view.payments).toHaveLength(2);
  const replay = await request.post(url + '/main/payments', {
    headers: ctx.headers,
    data: sent,
  });
  expect((await replay.json()).replayed).toBe(true);
  await dialog
    .getByRole('button', { name: 'Cerrar cuentas', exact: true })
    .click();
  await nav(page, 'Mesas');
  await page.locator('#entity-' + ctx.table.id).click();
  await dialog.getByRole('tab', { name: 'Cuenta', exact: true }).click();
  const tableBalance = dialog.getByRole('region', {
    name: 'Saldo de la mesa',
    exact: true,
  });
  await expect(tableBalance).toContainText('Total pendiente: $140.00');
  await expect(tableBalance).toContainText('abonos netos: $100.00');
  await expect(
    dialog.getByRole('button', {
      name: 'Registrar cobro y liberar',
      exact: true,
    }),
  ).toBeDisabled();
  await tableBalance
    .getByRole('button', { name: 'Abrir pedidos y cuentas', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Organizar cuentas', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: 'Abonar a Cuenta principal', exact: true })
    .click();
  await dialog.getByLabel('Efectivo (pesos)', { exact: true }).fill('140');
  await dialog
    .getByLabel('Motivo del movimiento', { exact: true })
    .fill('Liquidación restante');
  await dialog
    .getByRole('button', { name: 'Registrar abono', exact: true })
    .click();
  await expect(dialog).toContainText(
    'Abonos netos: $240.00 · saldo pendiente: $0.00',
  );
  await expect(
    dialog.getByRole('button', {
      name: 'Cerrar visita con saldo liquidado',
      exact: true,
    }),
  ).toBeDisabled();
  await dialog
    .getByRole('button', { name: 'Cerrar cuentas', exact: true })
    .click();
  const card = page.locator('#entity-' + order.id);
  for (const name of ['Preparar', 'Listo para entregar', 'Marcar entregado'])
    await card.getByRole('button', { name, exact: true }).click();
  await card
    .getByRole('button', { name: 'Organizar cuentas', exact: true })
    .click();
  await dialog
    .getByRole('button', {
      name: 'Cerrar visita con saldo liquidado',
      exact: true,
    })
    .click();
  await expect(dialog).toContainText('Visita cerrada');
  view = await (await request.get(url, { headers: ctx.headers })).json();
  const cash = view.payments.find((entry) => entry.amountCents === 4000);
  await dialog
    .getByRole('button', { name: 'Devolver abono ' + cash.id, exact: true })
    .click();
  await dialog
    .getByLabel('Importe a devolver (pesos)', { exact: true })
    .fill('10');
  await dialog
    .getByLabel('Motivo del movimiento', { exact: true })
    .fill('Ajuste autorizado QA');
  await dialog
    .getByRole('button', { name: 'Registrar devolución', exact: true })
    .click();
  await expect(dialog).toContainText(
    'Abonos netos: $230.00 · saldo pendiente: $0.00',
  );
  const final = await (await request.get(url, { headers: ctx.headers })).json();
  expect(final.payments).toHaveLength(4);
  expect(final.closed).toBe(true);
  expect(
    (
      await (
        await request.get(ctx.base + '/reports', { headers: ctx.headers })
      ).json()
    ).revenueCents,
  ).toBe(23000);
  const orders = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(orders).toHaveLength(1);
  expect(orders[0].status).toBe('paid');
  expect(orders[0].items).toEqual(order.items);
});

test('un abono incierto conserva el mismo envío al recargar la pestaña', async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: 360, height: 900 });
  const ctx = await prepare(request, false);
  const order = await (
    await request.post(ctx.base + '/orders', {
      headers: ctx.headers,
      data: {
        tableId: ctx.table.id,
        items: [{ productId: ctx.product.id, quantity: 2 }],
      },
    })
  ).json();
  const url = ctx.base + '/floor-visits/' + order.visitId + '/accounts';
  await login(page, ctx);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page
    .getByRole('button', { name: 'Organizar cuentas', exact: true })
    .click();
  let sent,
    lose = true;
  await page.route(
    '**/floor-visits/' + order.visitId + '/accounts/main/payments',
    async (route) => {
      if (!sent) {
        sent = route.request().postDataJSON();
        await route.fetch();
        await route.abort('failed');
      } else {
        expect(route.request().postDataJSON()).toEqual(sent);
        await route.continue();
      }
    },
  );
  await page.route('**/account-requests/*', async (route) => {
    if (lose) await route.abort('failed');
    else await route.continue();
  });
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('button', { name: 'Abonar a Cuenta principal', exact: true })
    .click();
  await dialog.getByLabel('Efectivo (pesos)', { exact: true }).fill('50');
  await dialog
    .getByLabel('Motivo del movimiento', { exact: true })
    .fill('Mismo anticipo');
  await dialog
    .getByRole('button', { name: 'Registrar abono', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText('Envío sin confirmar');
  expect(
    await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await dialog.screenshot({ path: info.outputPath('abono-pendiente-360.png') });
  expect(
    (await (await request.get(url, { headers: ctx.headers })).json()).payments,
  ).toHaveLength(1);
  await page.reload();
  await expect(page.locator('.workspace')).toBeVisible();
  await nav(page, 'Pedidos');
  await page
    .getByRole('button', { name: 'Organizar cuentas', exact: true })
    .click();
  await expect(dialog.getByRole('status')).toContainText(sent.clientRequestId);
  lose = false;
  await dialog
    .getByRole('button', { name: 'Reintentar mismo envío', exact: true })
    .click();
  await expect(dialog).toContainText(
    'Abonos netos: $50.00 · saldo pendiente: $190.00',
  );
  const view = await (await request.get(url, { headers: ctx.headers })).json();
  expect(view.payments).toHaveLength(1);
  expect(view.paidCents).toBe(5000);
});

test('cuentas divididas y unidas conservan cantidades, conflicto y traslado', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request, false);
  const saved = await (
    await request.post(ctx.base + '/orders', {
      headers: ctx.headers,
      data: {
        tableId: ctx.table.id,
        items: [{ productId: ctx.product.id, quantity: 2 }],
      },
    })
  ).json();
  const itemId = saved.items[0].id;
  const accountsUrl = ctx.base + '/floor-visits/' + saved.visitId + '/accounts';
  await login(page, ctx);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page
    .getByRole('button', { name: 'Organizar cuentas', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('button', { name: 'Añadir cuenta', exact: true })
    .click();
  await dialog.getByLabel('Nombre de cuenta 1', { exact: true }).fill('Ana');
  await dialog.getByLabel('Nombre de cuenta 2', { exact: true }).fill('Luis');
  await dialog
    .getByLabel('Unidades ' + itemId + ' en cuenta 1', { exact: true })
    .fill('1');
  await dialog
    .getByLabel('Unidades ' + itemId + ' en cuenta 2', { exact: true })
    .fill('1');
  await dialog
    .getByLabel('Motivo de organización', { exact: true })
    .fill('Cada persona paga su platillo');
  await dialog
    .getByRole('button', { name: 'Guardar cuentas', exact: true })
    .click();
  await expect(dialog).toContainText('revisión 1');
  await dialog.getByText('Historial de la cuenta', { exact: true }).click();
  await dialog.getByText('Detalle del cambio', { exact: true }).first().click();
  await expect(
    dialog.getByRole('heading', { name: 'Antes', exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole('heading', { name: 'Después', exact: true }),
  ).toBeVisible();
  const current = await (
    await request.get(accountsUrl, { headers: ctx.headers })
  ).json();
  expect(current.accounts.map((account) => account.totalCents)).toEqual([
    12000, 12000,
  ]);
  await dialog
    .getByLabel('Nombre de cuenta 1', { exact: true })
    .fill('Borrador local');
  await dialog
    .getByLabel('Motivo de organización', { exact: true })
    .fill('Mi edición');
  const otherSession = await (
    await request.post(API + '/api/auth/login', {
      data: { email: 'plataforma@demo.local', password: 'demo1234' },
    })
  ).json();
  const changed = await request.put(accountsUrl, {
    headers: { authorization: 'Bearer ' + otherSession.accessToken },
    data: {
      expectedRevision: current.revision,
      expectedOrdersToken: current.ordersToken,
      reason: 'Otra sesión actualiza',
      accounts: current.accounts.map((account, index) => ({
        id: account.id,
        label: index === 0 ? 'Otra sesión' : account.label,
        lines: account.lines,
      })),
    },
  });
  expect(changed.status()).toBe(200);
  await dialog
    .getByRole('button', { name: 'Guardar cuentas', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText(
    'cuenta o los pedidos cambiaron',
  );
  await expect(
    dialog.getByLabel('Nombre de cuenta 1', { exact: true }),
  ).toHaveValue('Borrador local');
  await dialog
    .getByRole('button', {
      name: 'Descartar borrador y consultar',
      exact: true,
    })
    .click();
  await expect(
    dialog.getByLabel('Nombre de cuenta 1', { exact: true }),
  ).toHaveValue('Otra sesión');
  await dialog
    .getByRole('button', { name: 'Cerrar cuentas', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Precuenta de mesa', exact: true })
    .click();
  await expect(dialog).toContainText('Otra sesión');
  await expect(dialog).toContainText('Luis');
  await expect(dialog).toContainText('Importe de cuenta: $120.00');
  await dialog
    .getByRole('button', { name: 'Cerrar documento', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Organizar cuentas', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: 'Unir en una cuenta', exact: true })
    .click();
  await dialog
    .getByLabel('Motivo de organización', { exact: true })
    .fill('Un solo responsable');
  await dialog
    .getByRole('button', { name: 'Guardar cuentas', exact: true })
    .click();
  await expect(dialog).toContainText('revisión 3');
  await dialog
    .getByRole('button', { name: 'Cerrar cuentas', exact: true })
    .click();
  const target = await (
    await request.post(ctx.base + '/tables', {
      headers: ctx.headers,
      data: { label: 'Destino QA', seats: 4 },
    })
  ).json();
  await page
    .getByRole('button', { name: 'Trasladar pedido', exact: true })
    .click();
  await dialog
    .getByRole('combobox', { name: 'Mesa de destino', exact: true })
    .selectOption(target.id);
  await dialog
    .getByLabel('Motivo del traslado', { exact: true })
    .fill('El grupo cambia de mesa');
  await dialog
    .getByRole('button', { name: 'Confirmar traslado', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.order-card')).toContainText('Destino QA');
  const after = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(after).toHaveLength(1);
  expect(after[0].id).toBe(saved.id);
  expect(after[0].items).toEqual(saved.items);
  expect(after[0].totalCents).toBe(saved.totalCents);
  expect(after[0].visitId).not.toBe(saved.visitId);
  expect(
    (await (await request.get(accountsUrl, { headers: ctx.headers })).json())
      .totalCents,
  ).toBe(0);
});

for (const width of [360, 768, 1440])
  test(
    'editor de cuentas adaptable a ' + width + ' px',
    async ({ page, request }, info) => {
      const ctx = await prepare(request, false);
      await request.post(ctx.base + '/orders', {
        headers: ctx.headers,
        data: {
          tableId: ctx.table.id,
          items: [{ productId: ctx.product.id, quantity: 2 }],
        },
      });
      await page.setViewportSize({ width, height: 900 });
      await login(page, ctx);
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await page
        .getByRole('button', { name: 'Organizar cuentas', exact: true })
        .click();
      const dialog = page.getByRole('dialog');
      await dialog
        .getByRole('button', { name: 'Añadir cuenta', exact: true })
        .click();
      await expect(
        dialog.getByLabel('Nombre de cuenta 2', { exact: true }),
      ).toBeVisible();
      expect(
        await dialog.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await dialog.screenshot({
        path: info.outputPath('cuentas-' + width + '.png'),
      });
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    },
  );

test('imprimir y reimprimir conserva pedido, cocina, entrega y cobro demo', async ({
  page,
  request,
}, info) => {
  const ctx = await prepare(request);
  const saved = await (
    await request.post(ctx.base + '/orders', {
      headers: ctx.headers,
      data: {
        tableId: ctx.table.id,
        clientRequestId: crypto.randomUUID(),
        items: [
          {
            productId: ctx.product.id,
            quantity: 2,
            choices: ['large', 'cheese'],
            notes: '<script>no ejecutar</script>',
          },
        ],
      },
    })
  ).json();
  await login(page, ctx);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const card = page.locator('#entity-' + saved.id);
  const writes = [];
  page.on('request', (req) => {
    if (
      req.url().startsWith(ctx.base) &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method())
    )
      writes.push(req.method() + ' ' + req.url());
  });
  await page.evaluate(() => {
    window.print = () => {
      window.__printAttempts = (window.__printAttempts || 0) + 1;
    };
  });
  await card.getByRole('button', { name: 'Comanda', exact: true }).click();
  const preview = page.getByRole('dialog');
  await expect(preview).toContainText('2 × Tacos QA');
  await expect(preview).toContainText('Grande · Queso');
  await expect(preview).toContainText('<script>no ejecutar</script>');
  await expect(preview.locator('script')).toHaveCount(0);
  await preview
    .getByRole('button', { name: 'Imprimir / Guardar PDF', exact: true })
    .click();
  await preview
    .getByRole('button', { name: 'Imprimir / Guardar PDF', exact: true })
    .click();
  await expect(preview).toContainText('REIMPRESIÓN');
  expect(await page.evaluate(() => window.__printAttempts)).toBe(2);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.management-shell')).toBeHidden();
  await expect(
    preview.getByRole('button', { name: 'Cerrar documento', exact: true }),
  ).toBeHidden();
  const pdf = await page.pdf({ path: info.outputPath('comanda.pdf') });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await page.emulateMedia({ media: 'screen' });
  await preview
    .getByRole('button', { name: 'Cerrar documento', exact: true })
    .click();
  await expect(
    card.getByRole('button', { name: 'Comanda', exact: true }),
  ).toBeFocused();
  await card
    .getByRole('button', { name: 'Precuenta de mesa', exact: true })
    .click();
  await expect(preview).toContainText('Total registrado: $310.00');
  await expect(preview).toContainText('Cuenta pendiente de cobro');
  await preview
    .getByRole('button', { name: 'Imprimir / Guardar PDF', exact: true })
    .click();
  await preview
    .getByRole('button', { name: 'Cerrar documento', exact: true })
    .click();
  expect(writes).toEqual([]);
  for (const name of ['Preparar', 'Listo para entregar', 'Marcar entregado']) {
    await card.getByRole('button', { name, exact: true }).click();
  }
  const paid = await request.post(
    ctx.base + '/tables/' + ctx.table.id + '/checkout',
    { headers: ctx.headers },
  );
  expect(paid.status()).toBe(200);
  expect((await paid.json()).totalCents).toBe(31000);
  await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await card.getByRole('button', { name: 'Comprobante', exact: true }).click();
  await expect(preview).toContainText('Registro interno de pago');
  await expect(preview).toContainText('Documento sin valor fiscal');
  await expect(preview).toContainText('Total registrado: $310.00');
  await preview
    .getByRole('button', { name: 'Imprimir / Guardar PDF', exact: true })
    .click();
  await preview
    .getByRole('button', { name: 'Cerrar documento', exact: true })
    .click();
  const orders = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(orders).toHaveLength(1);
  expect(orders[0].items).toEqual(saved.items);
  expect(orders[0].status).toBe('paid');
  expect(orders[0].revision).toBe(5);
  const history = await (
    await request.get(ctx.base + '/orders/' + saved.id + '/history', {
      headers: ctx.headers,
    })
  ).json();
  expect(history.events.map((event) => event.toStatus)).toEqual([
    'new',
    'preparing',
    'ready',
    'served',
    'paid',
  ]);
  expect(writes).toHaveLength(3);
});

for (const width of [360, 768, 1440])
  test(
    'vista previa de documento adaptable a ' + width + ' px',
    async ({ page, request }, info) => {
      const ctx = await prepare(request, false);
      await request.post(ctx.base + '/orders', {
        headers: ctx.headers,
        data: {
          tableId: ctx.table.id,
          items: [{ productId: ctx.product.id, quantity: 1 }],
        },
      });
      await page.setViewportSize({ width, height: 900 });
      await login(page, ctx);
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await page
        .getByRole('button', { name: 'Precuenta de mesa', exact: true })
        .click();
      await expect(page.getByRole('dialog')).toContainText(
        'Total registrado: $120.00',
      );
      expect(
        await page
          .getByRole('dialog')
          .evaluate((element) => element.scrollWidth <= element.clientWidth),
      ).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page
        .getByRole('dialog')
        .screenshot({ path: info.outputPath('documento-' + width + '.png') });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    },
  );
test('carrito envía preparaciones distintas, extras y notas por línea a Cocina', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request);
  await login(page, ctx);
  await page
    .getByRole('button', { name: 'Añadir Tacos QA', exact: true })
    .click();
  await page.getByLabel('Cantidad · línea 1', { exact: true }).fill('2');
  await page
    .getByLabel('Tamaño · línea 1', { exact: true })
    .selectOption('large');
  await page
    .locator('.order-line')
    .first()
    .getByRole('checkbox', { name: /Queso/ })
    .check();
  await page
    .getByLabel('Notas del platillo · línea 1', { exact: true })
    .fill('Sin cebolla');
  await page
    .getByRole('button', { name: 'Añadir Tacos QA', exact: true })
    .click();
  await page
    .getByLabel('Tamaño · línea 2', { exact: true })
    .selectOption('normal');
  await page
    .getByLabel('Notas del platillo · línea 2', { exact: true })
    .fill('Otra preparación');
  await expect(
    page.getByText('Total estimado: $430.00', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const orders = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(orders).toHaveLength(1);
  expect(orders[0].totalCents).toBe(43000);
  expect(orders[0].items.map((line) => line.notes)).toEqual([
    'Sin cebolla',
    'Otra preparación',
  ]);
  await nav(page, 'Cocina');
  await expect(page.locator('.order-card')).toContainText('Sin cebolla');
  await expect(page.locator('.order-card')).toContainText('Otra preparación');
  await expect(page.locator('.order-card')).toContainText('Grande');
  await expect(page.locator('.order-card')).toContainText('Queso');
});
test('un precio cambiado conserva el borrador y exige revisar el catálogo', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request, false);
  await login(page, ctx);
  await page
    .getByRole('button', { name: 'Añadir Tacos QA', exact: true })
    .click();
  await page
    .getByLabel('Notas del platillo · línea 1', { exact: true })
    .fill('Conservar esta nota');
  expect(
    (
      await request.patch(ctx.base + '/products/' + ctx.product.id, {
        headers: ctx.headers,
        data: { ...ctx.product, priceCents: 15000 },
      })
    ).ok(),
  ).toBe(true);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'El precio cambió',
  );
  await expect(
    page.getByLabel('Notas del platillo · línea 1', { exact: true }),
  ).toHaveValue('Conservar esta nota');
  expect(
    await (
      await request.get(ctx.base + '/orders', { headers: ctx.headers })
    ).json(),
  ).toEqual([]);
  await page
    .getByRole('button', { name: 'Actualizar catálogo', exact: true })
    .click();
  await expect(
    page.getByText('Total estimado: $150.00', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel('Notas del platillo · línea 1', { exact: true }),
  ).toHaveValue('Conservar esta nota');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const saved = await (
    await request.get(ctx.base + '/orders', { headers: ctx.headers })
  ).json();
  expect(saved).toHaveLength(1);
  expect(saved[0].totalCents).toBe(15000);
});
test('gerente configura variantes y extras desde Menú', async ({
  page,
  request,
}) => {
  const ctx = await prepare(request, false);
  await login(page, ctx);
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await nav(page, 'Menú');
  await page
    .getByRole('button', { name: 'Variantes y extras', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Añadir variante', exact: true }),
  ).toBeEnabled();
  await page
    .getByRole('button', { name: 'Añadir variante', exact: true })
    .click();
  await page.getByLabel('Nombre del grupo · 1', { exact: true }).fill('Tamaño');
  await page.getByLabel('Opción 1.1', { exact: true }).fill('Normal');
  await page
    .getByRole('button', { name: 'Añadir opción al grupo 1', exact: true })
    .click();
  await page.getByLabel('Opción 1.2', { exact: true }).fill('Grande');
  await page.getByLabel('Adicional en pesos 1.2', { exact: true }).fill('25');
  await page
    .getByRole('button', { name: 'Añadir extras', exact: true })
    .click();
  await page.getByLabel('Opción 2.1', { exact: true }).fill('Queso');
  await page.getByLabel('Adicional en pesos 2.1', { exact: true }).fill('10');
  await page
    .getByRole('button', { name: 'Guardar opciones', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const saved = await (
    await request.get(ctx.base + '/products/' + ctx.product.id + '/options', {
      headers: ctx.headers,
    })
  ).json();
  expect(saved.groups[0].minSelections).toBe(1);
  expect(saved.groups[0].choices[1].priceDeltaCents).toBe(2500);
  expect(saved.groups[1].choices[0].priceDeltaCents).toBe(1000);
});
for (const width of [360, 768, 1440])
  test(
    'compositor accesible y adaptable a ' + width + ' px',
    async ({ page, request }, info) => {
      await page.setViewportSize({ width, height: 900 });
      const ctx = await prepare(request);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await login(page, ctx);
      await page
        .getByLabel('Buscar platillo', { exact: true })
        .fill('no existe');
      await expect(
        page.getByText('No hay platillos que coincidan.', { exact: true }),
      ).toBeVisible();
      await page.getByLabel('Buscar platillo', { exact: true }).fill('tacos');
      await page
        .getByRole('button', { name: 'Añadir Tacos QA', exact: true })
        .click();
      await page
        .getByLabel('Tamaño · línea 1', { exact: true })
        .selectOption('normal');
      const dialog = page.getByRole('dialog');
      expect(
        await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await dialog.screenshot({
        path: info.outputPath('compositor-' + width + '.png'),
      });
      await page
        .getByLabel('Notas del platillo · línea 1', { exact: true })
        .focus();
      await page.keyboard.type('Nota de teclado');
      await page
        .getByRole('button', { name: 'Guardar', exact: true })
        .scrollIntoViewIfNeeded();
      await dialog.screenshot({
        path: info.outputPath('carrito-' + width + '.png'),
      });
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      expect(errors).toEqual([]);
    },
  );
