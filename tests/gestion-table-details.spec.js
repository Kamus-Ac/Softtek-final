import { test, expect } from '@playwright/test';
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
let token;
async function setup(request) {
  if (!token) {
    const response = await request.post(API + '/api/auth/login', {
      data: { email: 'plataforma@demo.local', password: 'demo1234' },
    });
    expect(response.ok()).toBe(true);
    token = (await response.json()).accessToken;
  }
  const headers = { authorization: 'Bearer ' + token };
  const response = await request.post(API + '/api/restaurants', {
    headers,
    data: {
      name: 'Ficha QA',
      slug: 'ficha-' + crypto.randomUUID().slice(0, 8),
      city: 'Puebla',
    },
  });
  expect(response.ok()).toBe(true);
  const restaurant = await response.json(),
    base = API + '/api/restaurants/' + restaurant.id;
  const table = await (
    await request.post(base + '/tables', {
      headers,
      data: { label: 'Mesa de prueba', seats: 4 },
    })
  ).json();
  const waiter = await (
    await request.post(base + '/users', {
      headers,
      data: {
        name: 'Alex QA',
        email: crypto.randomUUID() + '@ficha.test',
        password: 'demo1234',
        consent: true,
        role: 'mesero',
      },
    })
  ).json();
  expect(waiter.id).toBeTruthy();
  expect(
    (
      await request.patch(base + '/floor-tables/' + table.id + '/control', {
        headers,
        data: { expectedRevision: 0, assignedWaiterId: waiter.id },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.post(base + '/tables/' + table.id + '/occupy', { headers })
    ).ok(),
  ).toBe(true);
  return { headers, restaurant, base, table, waiter };
}
async function open(page, ctx) {
  await page.goto(GESTION + '/acceso');
  await page
    .getByLabel('Correo', { exact: true })
    .fill('plataforma@demo.local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Abrir menú', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('combobox', { name: 'Restaurante', exact: true })
    .selectOption(ctx.restaurant.id);
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Mesas', exact: true })
    .click();
  await page.locator('#entity-' + ctx.table.id).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}
for (const width of [360, 768, 1440])
  test(
    'ficha permite capturar sin perder contexto a ' + width + ' px',
    async ({ page, request }) => {
      await page.setViewportSize({ width, height: 900 });
      const ctx = await setup(request);
      await open(page, ctx);
      const dialog = page.getByRole('dialog'),
        input = dialog.getByLabel('Comensales presentes', { exact: true });
      await expect(input).toHaveValue('');
      await expect(
        dialog.getByRole('combobox', { name: 'Mesero asignado', exact: true }),
      ).toHaveValue(ctx.waiter.id);
      await dialog
        .getByRole('button', { name: 'Aumentar comensales', exact: true })
        .click();
      await dialog
        .getByRole('button', { name: 'Aumentar comensales', exact: true })
        .click();
      await expect(input).toHaveValue('2');
      const tab = dialog.getByRole('tab', { name: 'Servicio', exact: true });
      await tab.focus();
      await page.keyboard.press('ArrowRight');
      await expect(
        dialog.getByRole('tab', { name: 'Cuenta', exact: true }),
      ).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(
        dialog.getByRole('tab', { name: 'Administración', exact: true }),
      ).toHaveAttribute('aria-selected', 'true');
      await tab.click();
      await expect(input).toHaveValue('2');
      await dialog
        .getByRole('button', { name: 'Guardar comensales', exact: true })
        .click();
      await expect(dialog).toContainText('Comensales guardados');
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('.visit-stats')).toContainText(
        'Declaración manual',
      );
      await expect(input).toHaveValue('2');
      await dialog
        .locator('.table-detail-body')
        .evaluate((n) => (n.scrollTop = 0));
      expect(await dialog.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
        true,
      );
      expect(
        await dialog
          .locator('.table-detail-body')
          .evaluate((n) => n.scrollWidth <= n.clientWidth),
      ).toBe(true);
      const button = dialog.getByRole('button', {
          name: 'Tomar pedido',
          exact: true,
        }),
        box = await button.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y + box.height).toBeLessThanOrEqual(900);
      await dialog.screenshot({
        path: test.info().outputPath('ficha-mesa-' + width + '.png'),
      });
      await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await page.locator('#entity-' + ctx.table.id).click();
      await expect(input).toHaveValue('2');
    },
  );

test('ficha conserva borrador al desconectar y muestra conflicto sin cerrar ni sobrescribir', async ({
  page,
  request,
  context,
}) => {
  const ctx = await setup(request);
  await open(page, ctx);
  const dialog = page.getByRole('dialog'),
    input = dialog.getByLabel('Comensales presentes', { exact: true });
  await input.fill('3');
  await context.setOffline(true);
  await expect(dialog).toContainText('Sin conexión. Conservamos');
  await expect(input).toHaveValue('3');
  await expect(
    dialog.getByRole('button', { name: 'Guardar comensales', exact: true }),
  ).toBeDisabled();
  await context.setOffline(false);
  await expect(input).toBeEnabled();
  await expect(input).toHaveValue('3');
  await dialog
    .getByRole('tab', { name: 'Administración', exact: true })
    .click();
  const form = dialog.getByRole('form', {
    name: 'Disponibilidad operativa',
    exact: true,
  });
  // A repeated ready state remains a valid request, but a stale revision must fail.
  await form
    .getByRole('combobox', { name: 'Disponibilidad de mesa', exact: true })
    .selectOption('ready');
  const state = await (
    await request.get(ctx.base + '/floor-state', { headers: ctx.headers })
  ).json();
  const table = state.tables.find((t) => t.id === ctx.table.id);
  expect(
    (
      await request.patch(
        ctx.base + '/floor-tables/' + ctx.table.id + '/control',
        {
          headers: ctx.headers,
          data: {
            expectedRevision: table.controlRevision,
            assignedWaiterId: null,
          },
        },
      )
    ).ok(),
  ).toBe(true);
  await form
    .getByRole('button', { name: 'Guardar disponibilidad', exact: true })
    .click();
  await expect(form).toContainText('La mesa cambió');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: 'Servicio', exact: true }).click();
  await expect(input).toHaveValue('3');
  await dialog
    .getByRole('button', { name: 'Guardar comensales', exact: true })
    .click();
  await expect(dialog).toContainText('Comensales guardados');
  const final = await (
    await request.get(ctx.base + '/floor-state', { headers: ctx.headers })
  ).json();
  const saved = final.tables.find((t) => t.id === ctx.table.id);
  expect(saved.activeVisit.guestCount).toBe(3);
  expect(saved.assignedWaiterId).toBe(null);
  expect(saved.status).toBe('occupied');
});
