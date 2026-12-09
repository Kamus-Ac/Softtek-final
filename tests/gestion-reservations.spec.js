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
  const calendar = page.getByRole('region', { name: 'Calendario de reservas' });
  const bookedDay = calendar.getByRole('button', { name: /, 3 reservas$/ });
  await expect(bookedDay).toHaveAttribute('aria-pressed', 'true');
  const month = await calendar.getByRole('heading').textContent();
  await calendar.getByRole('button', { name: 'Mes siguiente' }).click();
  await expect(calendar.getByRole('heading')).not.toHaveText(month);
  await calendar.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(calendar.getByRole('heading')).toHaveText(month);
  await bookedDay.click();
  await page.screenshot({
    path: 'test-results/calendario-reservas.png',
    fullPage: true,
  });
  await expect(
    page.getByLabel('Filtrar por fecha', { exact: true }),
  ).toHaveValue(ctx.date);
  await page.getByRole('button', { name: '+ Reserva', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByLabel('Fecha', { exact: true }),
  ).toHaveValue(ctx.date);
  await page
    .getByRole('button', { name: 'Cerrar reserva', exact: true })
    .click();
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

test('reserva en Pública, reprograma y recibe en Gestión, consulta ficha y cierra visita sin duplicar', async ({
  page,
  request,
  context,
}) => {
  const ctx = await setup(request);
  expect(
    (
      await request.patch(ctx.base, {
        headers: ctx.headers,
        data: { openingTime: '00:00', closingTime: '23:59' },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.put(ctx.base + '/page', {
        headers: ctx.headers,
        data: { projectData: {}, html: '<h2>Reservas QA</h2>', css: '' },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await request.post(ctx.base + '/page/publish', { headers: ctx.headers })
    ).ok(),
  ).toBe(true);
  const visitor = await context.newPage();
  await visitor.goto(PUBLIC + '/' + ctx.r.slug);
  await visitor.getByLabel('Fecha', { exact: true }).fill(ctx.date);
  await visitor.getByLabel('Hora', { exact: true }).fill('14:00');
  await visitor
    .getByRole('button', { name: 'Consultar disponibilidad', exact: true })
    .click();
  await visitor.locator('[name=tableId]').selectOption(ctx.table.id);
  await visitor
    .getByLabel('Tu nombre', { exact: true })
    .fill('Recepción pública QA');
  await visitor
    .getByLabel('Correo de confirmación', { exact: true })
    .fill('recepcion@reservas.test');
  await visitor.getByRole('checkbox').check();
  const createdResponse = visitor.waitForResponse(
    (r) =>
      r.url().endsWith('/public/restaurants/' + ctx.r.slug + '/reservations') &&
      r.request().method() === 'POST',
  );
  await visitor
    .getByRole('button', { name: 'Confirmar reserva', exact: true })
    .click();
  const created = await (await createdResponse).json();
  await expect(
    visitor.getByRole('heading', { name: 'Reserva confirmada', exact: true }),
  ).toBeVisible();
  await login(page, ctx);
  const card = page.locator('#entity-' + created.id);
  await expect(card).toContainText('Recepción pública QA');
  // Move the same public reservation close to server time, including the end-of-day window.
  const floor = await (
    await request.get(ctx.base + '/floor-state', { headers: ctx.headers })
  ).json();
  const now = new Date(floor.serverNow);
  const timeOf = (instant) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Mexico_City',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(instant);
  const dayOf = (instant) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(instant);
  const [hour, minute] = timeOf(now).split(':').map(Number),
    minutes = hour * 60 + minute;
  const next = minutes >= 1350 ? 0 : Math.min(minutes + 5, 1349);
  const near = {
    date:
      minutes >= 1350
        ? dayOf(new Date(now.getTime() + 2 * 3600000))
        : dayOf(now),
    time:
      String(Math.floor(next / 60)).padStart(2, '0') +
      ':' +
      String(next % 60).padStart(2, '0'),
  };
  await card
    .getByRole('button', { name: 'Cambiar horario o mesa', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Fecha', { exact: true }).fill(near.date);
  await dialog.getByLabel('Hora', { exact: true }).fill(near.time);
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
  await card
    .getByRole('button', { name: 'Marcar llegada', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: 'Confirmar llegada', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText('Llegada registrada');
  await nav(page, 'Mesas');
  await page.locator('#entity-' + ctx.table.id).click();
  await expect(dialog.locator('.visit-stats')).toContainText(
    'Reserva declarada',
  );
  await expect(
    dialog.getByLabel('Comensales presentes', { exact: true }),
  ).toHaveValue('2');
  const before = await (
    await request.get(ctx.base + '/floor-state', { headers: ctx.headers })
  ).json();
  const active = before.tables.find((t) => t.id === ctx.table.id).activeVisit;
  expect(active.guestCount).toBe(2);
  expect(active.guestSource).toBe('reservation');
  await dialog.getByRole('tab', { name: 'Cuenta', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'Registrar cobro y liberar', exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await nav(page, 'Reservas');
  await expect(card).toContainText('Completada');
  const after = await (
    await request.get(ctx.base + '/floor-state', { headers: ctx.headers })
  ).json();
  expect(after.tables.find((t) => t.id === ctx.table.id).activeVisit).toBe(
    null,
  );
  expect(
    await (
      await request.get(ctx.base + '/reservations', { headers: ctx.headers })
    ).json(),
  ).toHaveLength(1);
  await visitor.reload();
  await expect(
    visitor.getByRole('button', { name: 'Cancelar mi reserva', exact: true }),
  ).toHaveCount(0);
});

test('Pública y Gestión compiten por una mesa y excluyen las bloqueadas, luego cancelan sin ocupar', async ({
  page,
  request,
  context,
}) => {
  const ctx = await setup(request);
  const second = await (
    await request.post(ctx.base + '/tables', {
      headers: ctx.headers,
      data: { label: 'Mesa bloqueada QA', seats: 4 },
    })
  ).json();
  expect(
    (
      await request.patch(
        ctx.base + '/floor-tables/' + second.id + '/control',
        {
          headers: ctx.headers,
          data: {
            expectedRevision: 0,
            availability: 'blocked',
            reason: 'Mobiliario en revisión',
          },
        },
      )
    ).ok(),
  ).toBe(true);
  const query = { date: ctx.date, time: '14:00', guests: 2 };
  for (const path of [
    ctx.base + '/reservation-availability',
    API + '/public/restaurants/' + ctx.r.slug + '/availability',
  ]) {
    const available = await (
      await request.get(path, { headers: ctx.headers, params: query })
    ).json();
    expect(available.map((t) => t.id)).toEqual([ctx.table.id]);
  }
  const data = {
    ...query,
    tableId: ctx.table.id,
    name: 'Concurrencia pública QA',
    email: 'race@reservas.test',
    consent: true,
  };
  const results = await Promise.all([
    request.post(ctx.base + '/reservations', { headers: ctx.headers, data }),
    request.post(API + '/public/restaurants/' + ctx.r.slug + '/reservations', {
      data,
    }),
  ]);
  expect(results.map((r) => r.status()).sort()).toEqual([201, 409]);
  const winner = await results.find((r) => r.status() === 201).json();
  expect(
    (
      await request.post(ctx.base + '/reservations', {
        headers: ctx.headers,
        data: { ...data, tableId: second.id },
      })
    ).status(),
  ).toBe(409);
  await login(page, ctx);
  const card = page.locator('#entity-' + winner.id);
  await card
    .getByRole('button', { name: 'Cancelar reserva', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirmar cancelación', exact: true })
    .click();
  await expect(card).toContainText('Cancelada');
  const visitor = await context.newPage();
  await visitor.goto(winner.confirmationUrl);
  await expect(
    visitor.getByRole('heading', { name: 'Reserva cancelada', exact: true }),
  ).toBeVisible();
  const floor = await (
    await request.get(ctx.base + '/floor-state', { headers: ctx.headers })
  ).json();
  expect(floor.tables.find((t) => t.id === ctx.table.id).status).toBe('free');
  expect(floor.tables.find((t) => t.id === ctx.table.id).activeVisit).toBe(
    null,
  );
  expect(floor.tables.find((t) => t.id === second.id).availability).toBe(
    'blocked',
  );
  const rows = await (
    await request.get(ctx.base + '/reservations', { headers: ctx.headers })
  ).json();
  expect(rows).toHaveLength(1);
  expect(rows[0].status).toBe('cancelled');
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
