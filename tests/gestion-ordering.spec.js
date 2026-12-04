import { test, expect } from '@playwright/test';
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
async function prepare(request, configured = true) {
  const session = await (
    await request.post(API + '/api/auth/login', {
      data: { email: 'plataforma@demo.local', password: 'demo1234' },
    })
  ).json();
  const headers = { authorization: 'Bearer ' + session.accessToken };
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
  await page.goto(GESTION);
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
