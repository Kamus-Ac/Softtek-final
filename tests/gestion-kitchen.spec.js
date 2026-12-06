import { test, expect } from '@playwright/test';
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
async function setup(request) {
  const session = await (
    await request.post(API + '/api/auth/login', {
      data: { email: 'plataforma@demo.local', password: 'demo1234' },
    })
  ).json();
  const headers = { authorization: 'Bearer ' + session.accessToken };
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
async function login(page, ctx) {
  await page.goto(GESTION);
  await page
    .getByLabel('Correo', { exact: true })
    .fill('plataforma@demo.local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Abrir menú', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('combobox', { name: 'Restaurante', exact: true })
    .selectOption(ctx.r.id);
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
        name: 'Preparar',
        exact: true,
      });
      await prepare.focus();
      await expect(prepare).toBeFocused();
      expect((await prepare.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page
        .locator('.kitchen-screen')
        .screenshot({
          path: test.info().outputPath('cocina-' + width + '.png'),
        });
    },
  );
