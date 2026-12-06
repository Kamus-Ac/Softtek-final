import { test, expect } from '@playwright/test';
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const PUBLIC = 'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175);
let fixtureToken;
async function setup(request) {
  if (!fixtureToken) {
    const response = await request.post(API + '/api/auth/login', {
      data: { email: 'plataforma@demo.local', password: 'demo1234' },
    });
    expect(response.ok()).toBe(true);
    fixtureToken = (await response.json()).accessToken;
  }
  const headers = { authorization: 'Bearer ' + fixtureToken };
  const response = await request.post(API + '/api/restaurants', {
    headers,
    data: {
      name: 'Reservas QA',
      slug: 'reservas-qa-' + crypto.randomUUID().slice(0, 8),
      city: 'Puebla',
    },
  });
  expect(response.ok()).toBe(true);
  const r = await response.json();
  const base = API + '/api/restaurants/' + r.id;
  const tableResponse = await request.post(base + '/tables', {
    headers,
    data: { label: 'Mesa Reservas QA', seats: 4 },
  });
  expect(tableResponse.ok()).toBe(true);
  const table = await tableResponse.json();
  const date = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  return { headers, base, r, table, date };
}
async function booking(request, ctx, changes = {}) {
  const response = await request.post(ctx.base + '/reservations', {
    headers: ctx.headers,
    data: {
      date: ctx.date,
      time: '14:00',
      guests: 2,
      name: 'María Reservas QA',
      email: 'maria@reservas.test',
      consent: true,
      tableId: ctx.table.id,
      ...changes,
    },
  });
  expect(response.status()).toBe(201);
  return response.json();
}
async function nav(page, label) {
  const menu = page.getByRole('button', { name: 'Abrir menú', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: label, exact: true })
    .click();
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
  await nav(page, 'Reservas');
}

test('agenda agrupa cronológicamente y combina fecha, turno, estado y búsqueda', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  await booking(request, ctx, { time: '19:00', name: 'Noche Reservas' });
  const cancelled = await booking(request, ctx, {
    time: '14:00',
    name: 'Reserva Cancelada',
  });
  expect(
    (
      await request.patch(ctx.base + '/reservations/' + cancelled.id, {
        headers: ctx.headers,
        data: { status: 'cancelled' },
      })
    ).ok(),
  ).toBe(true);
  await booking(request, ctx, { time: '10:00', name: 'María Mañana' });
  await login(page, ctx);
  const cards = page.locator('.reservation-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText('10:00');
  await expect(cards.last()).toContainText('19:00');
  await page.getByLabel('Filtrar por fecha', { exact: true }).fill(ctx.date);
  await page
    .getByLabel('Turno (franja horaria)', { exact: true })
    .selectOption('morning');
  await page
    .getByLabel('Estado de reserva', { exact: true })
    .selectOption('confirmed');
  await page
    .getByLabel('Buscar cliente, correo, mesa o referencia', { exact: true })
    .fill('maria');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('María Mañana');
  await expect(page.locator('.reservation-summary')).toContainText(
    'Personas previstas en confirmadas: 2',
  );
  await page
    .getByLabel('Buscar cliente, correo, mesa o referencia', { exact: true })
    .fill('inexistente');
  await expect(cards).toHaveCount(0);
  await expect(
    page.getByText('No hay reservas que coincidan con los filtros.', {
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Limpiar filtros de reservas', exact: true })
    .click();
  await expect(cards).toHaveCount(3);
  const failure = (route) =>
    route.fulfill({
      status: 503,
      json: { error: 'Agenda temporalmente no disponible' },
    });
  await page.route(ctx.base + '/reservations', failure);
  await page
    .getByRole('button', { name: 'Actualizar reservas', exact: true })
    .click();
  await expect(
    page.getByText('No se pudo actualizar la agenda.', { exact: false }),
  ).toBeVisible();
  await expect(cards).toHaveCount(3);
  await expect(
    cards.first().getByRole('button', { name: 'Marcar llegada', exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText('Última consulta:', { exact: false }),
  ).toBeVisible();
  await page.unroute(ctx.base + '/reservations', failure);
  await page
    .getByRole('button', { name: 'Actualizar reservas', exact: true })
    .click();
  await expect(
    cards.first().getByRole('button', { name: 'Marcar llegada', exact: true }),
  ).toBeEnabled();
});
for (const width of [360, 768, 1440])
  test(
    'agenda de reservas accesible a ' + width + ' px',
    async ({ page, request }) => {
      await page.setViewportSize({ width, height: 1000 });
      const ctx = await setup(request);
      await booking(request, ctx);
      await login(page, ctx);
      await expect(page.locator('.reservation-card')).toBeVisible();
      const search = page.getByLabel(
        'Buscar cliente, correo, mesa o referencia',
        { exact: true },
      );
      await search.focus();
      await expect(search).toBeFocused();
      expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page
        .locator('.reservations-screen')
        .screenshot({
          path: test.info().outputPath('reservas-' + width + '.png'),
        });
    },
  );
