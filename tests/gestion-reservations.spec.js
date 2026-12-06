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
test('crear reserva reconsulta capacidad y conserva el borrador si Pública gana la mesa', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 1000 });
  const ctx = await setup(request);
  await login(page, ctx);
  await page.getByRole('button', { name: '+ Reserva', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Fecha', { exact: true }).fill(ctx.date);
  await form.getByLabel('Hora', { exact: true }).fill('14:00');
  await form
    .getByLabel('Nombre del cliente', { exact: true })
    .fill('Creación Gestión');
  await form
    .getByLabel('Correo de confirmación', { exact: true })
    .fill('gestion@reservas.test');
  await form.getByRole('checkbox').check();
  const confirm = form.getByRole('button', {
    name: 'Confirmar reserva',
    exact: true,
  });
  await expect(confirm).toBeDisabled();
  await form
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await form
    .getByLabel('Mesa disponible', { exact: true })
    .selectOption(ctx.table.id);
  await expect(confirm).toBeEnabled();
  await form.getByLabel('Personas', { exact: true }).fill('5');
  await expect(confirm).toBeDisabled();
  await form
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await expect(form).toContainText('No hay mesas disponibles');
  await form.getByLabel('Personas', { exact: true }).fill('2');
  await form
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await form
    .getByLabel('Mesa disponible', { exact: true })
    .selectOption(ctx.table.id);
  expect(
    await form.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await form.screenshot({
    path: test.info().outputPath('crear-reserva-360.png'),
  });
  const publicBooking = await request.post(
    API + '/public/restaurants/' + ctx.r.slug + '/reservations',
    {
      data: {
        date: ctx.date,
        time: '14:00',
        guests: 2,
        name: 'Llegó desde Pública',
        email: 'publica@reservas.test',
        tableId: ctx.table.id,
        consent: true,
      },
    },
  );
  expect(publicBooking.status()).toBe(201);
  await confirm.click();
  await expect(form.getByRole('alert')).toContainText('ya no está disponible');
  await expect(
    form.getByLabel('Nombre del cliente', { exact: true }),
  ).toHaveValue('Creación Gestión');
  await expect(confirm).toBeDisabled();
  await form
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await expect(form).toContainText('No hay mesas disponibles');
  await form.getByLabel('Hora', { exact: true }).fill('16:00');
  await form
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await form
    .getByLabel('Mesa disponible', { exact: true })
    .selectOption(ctx.table.id);
  await confirm.click();
  await expect(form).toHaveCount(0);
  const rows = await (
    await request.get(ctx.base + '/reservations', { headers: ctx.headers })
  ).json();
  expect(rows).toHaveLength(2);
  const saved = rows.find((row) => row.name === 'Creación Gestión');
  await expect(page.locator('#entity-' + saved.id)).toContainText(
    '16:00–17:30',
  );
  await expect(page.locator('#entity-' + saved.id)).toBeFocused();
});

test('crear con respuesta perdida bloquea otro envío y permite revisar la agenda', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  await login(page, ctx);
  await page.getByRole('button', { name: '+ Reserva', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Fecha', { exact: true }).fill(ctx.date);
  await form.getByLabel('Hora', { exact: true }).fill('14:00');
  await form
    .getByLabel('Nombre del cliente', { exact: true })
    .fill('Respuesta incierta');
  await form
    .getByLabel('Correo de confirmación', { exact: true })
    .fill('incierta@reservas.test');
  await form.getByRole('checkbox').check();
  await form
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await form
    .getByLabel('Mesa disponible', { exact: true })
    .selectOption(ctx.table.id);
  const handler = async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.abort('failed');
  };
  await page.route(ctx.base + '/reservations', handler);
  await form
    .getByRole('button', { name: 'Confirmar reserva', exact: true })
    .click();
  await expect(form).toContainText('No se confirmó el resultado');
  await expect(
    form.getByRole('button', { name: 'Confirmar reserva', exact: true }),
  ).toBeDisabled();
  await expect(
    form.getByLabel('Nombre del cliente', { exact: true }),
  ).toHaveValue('Respuesta incierta');
  const rows = await (
    await request.get(ctx.base + '/reservations', { headers: ctx.headers })
  ).json();
  expect(rows).toHaveLength(1);
  await page.unroute(ctx.base + '/reservations', handler);
  await form
    .getByRole('button', { name: 'Cerrar reserva', exact: true })
    .click();
  await expect(page.locator('.reservation-card')).toHaveCount(1);
  await expect(page.locator('.reservation-card')).toContainText(
    'Respuesta incierta',
  );
});

test('cambio de horario conserva el borrador y exige revisar una modificación de otra sesión', async ({
  page,
  request,
}) => {
  const ctx = await setup(request);
  const row = await booking(request, ctx);
  await login(page, ctx);
  await page
    .getByRole('button', { name: 'Cambiar horario o mesa', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Fecha', { exact: true })).toHaveValue(
    ctx.date,
  );
  await expect(dialog.getByLabel('Hora', { exact: true })).toHaveValue('14:00');
  await dialog
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await dialog
    .getByLabel('Mesa disponible', { exact: true })
    .selectOption(ctx.table.id);
  await dialog.getByLabel('Hora', { exact: true }).fill('16:00');
  await dialog
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await dialog
    .getByLabel('Mesa disponible', { exact: true })
    .selectOption(ctx.table.id);
  const changed = await request.put(
    ctx.base + '/reservations/' + row.id + '/schedule',
    {
      headers: ctx.headers,
      data: {
        date: ctx.date,
        time: '18:00',
        guests: 2,
        tableId: ctx.table.id,
        expectedVersion: row.version,
      },
    },
  );
  expect(changed.status()).toBe(200);
  await dialog
    .getByRole('button', { name: 'Guardar cambios de reserva', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText('La reserva cambió');
  await expect(dialog.getByLabel('Hora', { exact: true })).toHaveValue('16:00');
  await dialog
    .getByRole('button', { name: 'Cerrar reserva', exact: true })
    .click();
  await expect(page.locator('#entity-' + row.id)).toContainText('18:00–19:30');
  await page
    .getByRole('button', { name: 'Cambiar horario o mesa', exact: true })
    .click();
  await dialog.getByLabel('Hora', { exact: true }).fill('16:00');
  await dialog
    .getByRole('button', { name: 'Consultar mesas', exact: true })
    .click();
  await dialog
    .getByLabel('Mesa disponible', { exact: true })
    .selectOption(ctx.table.id);
  await dialog
    .getByRole('button', { name: 'Guardar cambios de reserva', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#entity-' + row.id)).toContainText('16:00–17:30');
  const confirmation = await request.get(
    API + '/public/reservations/' + row.id,
    { params: { token: row.token } },
  );
  expect(confirmation.status()).toBe(200);
  const saved = await confirmation.json();
  expect(saved.version).not.toBe(row.version);
  expect(saved.status).toBe('confirmed');
});

test('cancelar exige confirmación y un cambio público obliga a revisar sin repetir la acción', async ({
  page,
  request,
}) => {
  const ctx = await setup(request),
    row = await booking(request, ctx);
  await login(page, ctx);
  await page
    .getByRole('button', { name: 'Cancelar reserva', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('dejará de apartar la mesa');
  expect(
    (
      await (
        await request.get(ctx.base + '/reservations', { headers: ctx.headers })
      ).json()
    )[0].status,
  ).toBe('confirmed');
  expect(
    (
      await request.post(API + '/public/reservations/' + row.id + '/cancel', {
        data: { token: row.token },
      })
    ).ok(),
  ).toBe(true);
  await dialog
    .getByRole('button', { name: 'Confirmar cancelación', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText('La reserva cambió');
  await expect(
    dialog.getByRole('button', { name: 'Confirmar cancelación', exact: true }),
  ).toBeDisabled();
  await dialog
    .getByRole('button', { name: 'Volver y actualizar agenda', exact: true })
    .click();
  await expect(page.locator('#entity-' + row.id)).toContainText('Cancelada');
  await expect(
    page.getByRole('button', { name: 'Marcar llegada', exact: true }),
  ).toHaveCount(0);
  await booking(request, ctx, {
    time: '18:00',
    name: 'Cancelación confirmada',
  });
  await page
    .getByRole('button', { name: 'Actualizar reservas', exact: true })
    .click();
  const card = page
    .locator('.reservation-card')
    .filter({ hasText: 'Cancelación confirmada' });
  await card
    .getByRole('button', { name: 'Cancelar reserva', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: 'Confirmar cancelación', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText('Cancelada');
});

test('llegada rechaza una fecha lejana y conserva el contexto de la reserva', async ({
  page,
  request,
}) => {
  const ctx = await setup(request),
    row = await booking(request, ctx);
  await login(page, ctx);
  await page
    .getByRole('button', { name: 'Marcar llegada', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Confirma cuando el grupo haya llegado');
  await dialog
    .getByRole('button', { name: 'Confirmar llegada', exact: true })
    .click();
  await expect(dialog.getByRole('alert')).toContainText(
    'cerca del horario reservado',
  );
  await expect(dialog).toBeVisible();
  const rows = await (
    await request.get(ctx.base + '/reservations', { headers: ctx.headers })
  ).json();
  expect(rows.find((r) => r.id === row.id).status).toBe('confirmed');
  await dialog
    .getByRole('button', { name: 'Volver y actualizar agenda', exact: true })
    .click();
  await expect(page.locator('#entity-' + row.id)).toContainText('Confirmada');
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
      await page.locator('.reservations-screen').screenshot({
        path: test.info().outputPath('reservas-' + width + '.png'),
      });
    },
  );
