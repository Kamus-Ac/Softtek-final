import { test, expect } from '@playwright/test';

const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const reportRoute = API + '/api/restaurants/demo/reports';

async function login(page, email = 'admin@demo.local') {
  await page.goto(GESTION);
  await page.getByLabel('Correo', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const title = email.startsWith('cocina')
    ? 'Cocina'
    : email.startsWith('mesero')
      ? 'Mesas'
      : email.startsWith('plataforma')
        ? 'Restaurantes'
        : 'Resumen';
  await expect(
    page.getByRole('main', { name: title, exact: true }),
  ).toBeVisible();
}

for (const width of [360, 768, 1440]) {
  test(
    'navegación adaptable y teclado a ' + width + ' px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await login(page);
      const toggle = page.getByRole('button', {
        name: 'Abrir menú',
        exact: true,
      });
      const navigation = page.getByRole('navigation', {
        name: 'Secciones de Gestión',
      });
      if (width <= 900) {
        await expect(navigation).not.toBeVisible();
        await toggle.click();
        await expect(
          page.getByRole('button', { name: 'Cerrar menú', exact: true }),
        ).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        await expect(toggle).toBeFocused();
        await toggle.click();
      } else {
        await expect(toggle).not.toBeVisible();
      }
      await expect(
        navigation.getByRole('button', { name: 'Resumen', exact: true }),
      ).toHaveAttribute('aria-current', 'page');
      await navigation
        .getByRole('button', { name: 'Mesas', exact: true })
        .click();
      await expect(page.locator('#main-content')).toBeFocused();
      await expect(
        page.getByRole('heading', { name: 'Mesas', exact: true }),
      ).toBeVisible();
      if (width <= 900) {
        await expect(navigation).not.toBeVisible();
        await toggle.click();
      }
      await expect(
        page.getByRole('button', { name: 'Cerrar sesión', exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page
        .getByRole('button', { name: 'Cerrar sesión', exact: true })
        .click();
      await expect(
        page.getByRole('heading', { name: 'Iniciar sesión' }),
      ).toBeVisible();
    },
  );
}

for (const email of ['cocina@demo.local', 'mesero@demo.local']) {
  test('menú móvil mantiene permisos de ' + email, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await login(page, email);
    await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
    const navigation = page.getByRole('navigation', {
      name: 'Secciones de Gestión',
    });
    await expect(
      navigation.getByRole('button', { name: 'Resumen', exact: true }),
    ).toHaveCount(0);
    await expect(
      navigation.getByRole('button', { name: 'Equipo', exact: true }),
    ).toHaveCount(0);
    await expect(
      navigation.getByRole('button', { name: 'Configuración', exact: true }),
    ).toHaveCount(0);
    await expect(
      navigation.getByRole('button', { name: 'Reservas', exact: true }),
    ).toHaveCount(email.startsWith('mesero') ? 1 : 0);
  });
}

test('Resumen contrasta seis indicadores con la API y declara sus periodos', async ({
  page,
}) => {
  await login(page);
  await expect(page.getByTestId('metric-occupancy')).toBeVisible();
  const { report, tables } = await page.evaluate(async (api) => {
    const session = JSON.parse(localStorage.getItem('rp-session'));
    const response = await fetch(api + '/api/restaurants/demo/reports', {
      headers: { authorization: 'Bearer ' + session.accessToken },
    });
    if (!response.ok) throw new Error('No se pudo contrastar el reporte');
    const tableResponse = await fetch(api + '/api/restaurants/demo/tables', {
      headers: { authorization: 'Bearer ' + session.accessToken },
    });
    if (!tableResponse.ok)
      throw new Error('No se pudieron contrastar las mesas');
    return {
      report: await response.json(),
      tables: await tableResponse.json(),
    };
  }, API);
  const values = {
    occupancy: report.occupied + ' de ' + report.tables,
    orders: String(report.activeOrders),
    revenue:
      new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
      }).format(report.revenueCents / 100) + ' MXN',
    reservations: String(report.reservations),
    alerts: String(report.alerts),
    service:
      report.averageFirstServiceSeconds === null
        ? 'Sin datos'
        : report.averageFirstServiceSeconds + ' s',
  };
  for (const [id, value] of Object.entries(values)) {
    await expect(
      page.getByTestId('metric-' + id).locator('.metric-value'),
    ).toHaveText(value);
  }
  await expect(page.getByTestId('metric-revenue')).toContainText('Acumulado');
  const free = tables.filter((table) => table.status === 'free').length;
  await expect(
    page.getByRole('region', { name: 'Cada mesa cuenta', exact: true }),
  ).toContainText(free + ' de ' + tables.length + ' mesas con estado Libre');
  await expect(page.getByTestId('metric-reservations')).toContainText(
    'todos los estados y fechas',
  );
  await expect(page.locator('.summary-definition').last()).toContainText(
    'no equivalen a ventas o reservas de hoy',
  );
});

test('indicadores abren secciones y pendientes enfocan entidades reales', async ({
  page,
}) => {
  await login(page);
  const accessToken = await page.evaluate(
    () => JSON.parse(localStorage.getItem('rp-session')).accessToken,
  );
  const headers = { authorization: 'Bearer ' + accessToken };
  const path = API + '/api/restaurants/demo';
  const send = async (endpoint, data, method = 'POST') => {
    const response = await page.request.fetch(path + endpoint, {
      method,
      headers,
      data,
    });
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  const table = await send('/tables', {
    label: 'Mesa enlaces resumen',
    seats: 4,
  });
  const products = await (
    await page.request.get(path + '/products', { headers })
  ).json();
  const order = await send('/orders', {
    tableId: table.id,
    items: [{ productId: products.find((p) => p.active).id, quantity: 1 }],
  });
  await send('/orders/' + order.id, { status: 'preparing' }, 'PATCH');
  await send('/orders/' + order.id, { status: 'ready' }, 'PATCH');
  const alert = await send('/vision-events', {
    tableId: table.id,
    eventType: 'table_unattended',
    source: 'test-summary',
    severity: 'warning',
    payload: { inference: false },
  });
  const reservation = await send('/reservations', {
    tableId: table.id,
    name: 'Reserva enlaces resumen',
    email: 'resumen@example.test',
    date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    time: '14:00',
    guests: 2,
    consent: true,
  });
  await page.reload();
  const returnToSummary = async () => {
    await page
      .getByRole('navigation')
      .getByRole('button', { name: 'Resumen', exact: true })
      .click();
    await expect(page.getByTestId('metric-occupancy')).toBeVisible();
  };
  for (const [id, title] of [
    ['occupancy', 'Mesas'],
    ['orders', 'Pedidos'],
    ['revenue', 'Reportes'],
    ['reservations', 'Reservas'],
    ['alerts', 'Alertas'],
    ['service', 'Reportes'],
  ]) {
    await page
      .getByTestId('metric-' + id)
      .getByRole('button')
      .click();
    await expect(page.locator('#view-title')).toHaveText(title);
    await returnToSummary();
  }
  for (const [group, title, id, section] of [
    ['Mesas sin atender', table.label, table.id, 'Mesas'],
    ['Listos para entregar', table.label, order.id, 'Pedidos'],
    [
      'Reservas por recibir',
      'Reserva enlaces resumen',
      reservation.id,
      'Reservas',
    ],
    ['Alertas por revisar', table.label, alert.id, 'Alertas'],
  ]) {
    await page
      .getByRole('region', { name: group, exact: true })
      .getByRole('button')
      .filter({ hasText: title })
      .click();
    await expect(page.locator('#view-title')).toHaveText(section);
    await expect(page.locator('[id="entity-' + id + '"]')).toBeFocused();
    await returnToSummary();
  }
});

test('carga inicial no inventa ceros y permite recuperarse de un error', async ({
  page,
}) => {
  let finish;
  const delayed = new Promise((resolve) => {
    finish = resolve;
  });
  const handler = async (route) => {
    await delayed;
    await route.fulfill({
      status: 503,
      json: { error: 'Reporte temporalmente fuera de servicio' },
    });
  };
  await page.route(reportRoute, handler);
  await login(page);
  await expect(
    page.getByTestId('metric-orders').locator('.metric-value'),
  ).toHaveText('—');
  await expect(
    page.getByRole('button', { name: 'Actualizar resumen', exact: true }),
  ).toBeDisabled();
  finish();
  await expect(page.locator('.dashboard').getByRole('alert')).toContainText(
    'no representan cero',
  );
  await expect(
    page.getByTestId('metric-orders').locator('.metric-value'),
  ).toHaveText('—');
  await page.unroute(reportRoute, handler);
  await page
    .getByRole('button', { name: 'Actualizar resumen', exact: true })
    .click();
  await expect(
    page.getByTestId('metric-orders').locator('.metric-value'),
  ).not.toHaveText('—');
  await expect(
    page.getByTestId('summary-updated').locator('time'),
  ).toHaveAttribute('datetime', /T/);
  await expect(page.locator('.dashboard').getByRole('alert')).toHaveCount(0);
});

test('error parcial no convierte reservas desconocidas en una lista vacía', async ({
  page,
}) => {
  const handler = (route) =>
    route.fulfill({ status: 503, json: { error: 'Reservas no disponibles' } });
  await page.route(API + '/api/restaurants/demo/reservations', handler);
  await login(page);
  await expect(
    page.getByTestId('metric-occupancy').locator('.metric-value'),
  ).not.toHaveText('—');
  const group = page.getByRole('region', {
    name: 'Reservas por recibir',
    exact: true,
  });
  await expect(group).toContainText('Pendientes no disponibles');
  await expect(group).not.toContainText('No hay reservas confirmadas');
  await expect(
    page
      .getByRole('region', { name: 'Listos para entregar', exact: true })
      .locator('time'),
  ).toHaveCount(1);
});

test('fallo posterior y desconexión conservan datos con su fecha, no como actuales', async ({
  page,
  context,
}) => {
  await login(page);
  const value = page.getByTestId('metric-occupancy').locator('.metric-value');
  await expect(value).not.toHaveText('—');
  const previousValue = await value.textContent();
  const previousDate = await page
    .getByTestId('summary-updated')
    .locator('time')
    .getAttribute('datetime');
  await page.route(reportRoute, (route) =>
    route.fulfill({ status: 503, json: { error: 'Reporte no disponible' } }),
  );
  await page
    .getByRole('button', { name: 'Actualizar resumen', exact: true })
    .click();
  await expect(page.locator('.dashboard').getByRole('alert')).toContainText(
    'Se conservan los valores',
  );
  await expect(value).toHaveText(previousValue);
  await expect(
    page.getByTestId('summary-updated').locator('time'),
  ).toHaveAttribute('datetime', previousDate);
  await context.setOffline(true);
  await expect(
    page.getByText('Sin conexión · los datos visibles no se actualizan.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Actualizar resumen', exact: true }),
  ).toBeDisabled();
  await expect(value).toHaveText(previousValue);
  await expect(
    page.getByRole('button', { name: 'Nuevo pedido', exact: true }),
  ).toBeDisabled();
  await context.setOffline(false);
  await page.unroute(reportRoute);
  await expect(
    page.getByRole('button', { name: 'Nuevo pedido', exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole('button', { name: 'Actualizar resumen', exact: true }),
  ).toBeEnabled();
  await page
    .getByRole('button', { name: 'Actualizar resumen', exact: true })
    .click();
  await expect(page.locator('.dashboard').getByRole('alert')).toHaveCount(0);
});

test('respuesta incompleta nunca se presenta como métrica válida', async ({
  page,
}) => {
  await page.route(reportRoute, (route) =>
    route.fulfill({ json: { tables: 6, occupied: 0 } }),
  );
  await login(page);
  await expect(page.locator('.dashboard').getByRole('alert')).toContainText(
    'Respuesta incompleta',
  );
  await expect(
    page.getByTestId('metric-revenue').locator('.metric-value'),
  ).toHaveText('—');
  await expect(page.getByTestId('summary-updated')).toContainText(
    'Sin una consulta válida',
  );
});

for (const width of [360, 768, 1440]) {
  test(
    'aceptación visual y teclado de Resumen a ' + width + ' px',
    async ({ page }, testInfo) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await login(page);
      await expect(
        page.getByRole('button', { name: 'Actualizar resumen', exact: true }),
      ).toBeEnabled();
      await expect(
        page.getByTestId('metric-orders').locator('.metric-value'),
      ).not.toHaveText('—');
      await expect(page.locator('main')).toHaveCount(1);
      await expect(page.locator('h1')).toHaveText('Resumen');
      await expect(
        page.getByRole('heading', { name: 'Cada mesa cuenta', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Servicio en marcha', exact: true }),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Nuevo pedido', exact: true })
        .click();
      await expect(
        page.getByRole('dialog', { name: 'Nuevo pedido' }),
      ).toBeVisible();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: 'Cancelar', exact: true })
        .click();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const sizes = await page
        .locator('.dashboard button')
        .evaluateAll((buttons) =>
          buttons.map((button) => ({
            font: parseFloat(getComputedStyle(button).fontSize),
            height: button.getBoundingClientRect().height,
          })),
        );
      expect(sizes.every((size) => size.font >= 14 && size.height >= 44)).toBe(
        true,
      );
      await page.screenshot({
        path: testInfo.outputPath('resumen-' + width + '.png'),
        fullPage: true,
      });
      await page
        .getByRole('link', { name: 'Saltar al contenido', exact: true })
        .focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#main-content')).toBeFocused();
      await page.getByTestId('metric-occupancy').getByRole('button').focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#view-title')).toHaveText('Mesas');
      await expect(page.locator('#main-content')).toBeFocused();
      expect(errors).toEqual([]);
    },
  );
}

test('cero real, vacíos y cambio de restaurante descartan respuestas tardías', async ({
  page,
}) => {
  await login(page, 'plataforma@demo.local');
  const token = await page.evaluate(
    () => JSON.parse(localStorage.getItem('rp-session')).accessToken,
  );
  const response = await page.request.post(API + '/api/restaurants', {
    headers: { authorization: 'Bearer ' + token },
    data: {
      name: 'Restaurante nuevo de prueba sin operaciones',
      slug: 'resumen-vacio-' + Date.now(),
      city: 'Ciudad de México',
    },
  });
  expect(response.ok()).toBeTruthy();
  const restaurant = await response.json();
  await page.reload();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Resumen', exact: true })
    .click();
  await expect(
    page.getByTestId('metric-occupancy').locator('.metric-value'),
  ).not.toHaveText('—');
  let release;
  let started;
  let finished;
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  const requested = new Promise((resolve) => {
    started = resolve;
  });
  const completed = new Promise((resolve) => {
    finished = resolve;
  });
  await page.route(reportRoute, async (route) => {
    const original = await route.fetch();
    started();
    await delayed;
    await route.fulfill({ response: original }).catch(() => {});
    finished();
  });
  await page
    .getByRole('button', { name: 'Actualizar resumen', exact: true })
    .click();
  await requested;
  await page
    .getByRole('combobox', { name: 'Restaurante', exact: true })
    .selectOption(restaurant.id);
  await expect(
    page.getByTestId('metric-occupancy').locator('.metric-value'),
  ).toHaveText('0 de 0');
  release();
  await completed;
  await expect(
    page.getByTestId('metric-occupancy').locator('.metric-value'),
  ).toHaveText('0 de 0');
  await expect(
    page.getByTestId('metric-revenue').locator('.metric-value'),
  ).toHaveText('$0.00 MXN');
  await expect(
    page.getByTestId('metric-service').locator('.metric-value'),
  ).toHaveText('Sin datos');
  await expect(
    page.getByRole('region', { name: 'Reservas por recibir', exact: true }),
  ).toContainText('No hay reservas confirmadas');
  await expect(
    page.getByRole('region', { name: 'Listos para entregar', exact: true }),
  ).toContainText('No hay pedidos listos');
  await expect(
    page.getByRole('region', { name: 'Mesas sin atender', exact: true }),
  ).toContainText('No hay mesas con estado');
});

test('un pendiente retirado no deja una selección silenciosa ni roba el foco', async ({
  page,
}) => {
  await login(page);
  const token = await page.evaluate(
    () => JSON.parse(localStorage.getItem('rp-session')).accessToken,
  );
  const headers = { authorization: 'Bearer ' + token };
  const path = API + '/api/restaurants/demo';
  const tableResponse = await page.request.post(path + '/tables', {
    headers,
    data: { label: 'Mesa pendiente retirado', seats: 2 },
  });
  expect(tableResponse.ok()).toBeTruthy();
  const table = await tableResponse.json();
  const products = await (
    await page.request.get(path + '/products', { headers })
  ).json();
  const orderResponse = await page.request.post(path + '/orders', {
    headers,
    data: {
      tableId: table.id,
      items: [
        {
          productId: products.find((product) => product.active).id,
          quantity: 1,
        },
      ],
    },
  });
  expect(orderResponse.ok()).toBeTruthy();
  const order = await orderResponse.json();
  for (const status of ['preparing', 'ready']) {
    const transition = await page.request.patch(path + '/orders/' + order.id, {
      headers,
      data: { status },
    });
    expect(transition.ok()).toBeTruthy();
  }
  await page.reload();
  const group = page.getByRole('region', {
    name: 'Listos para entregar',
    exact: true,
  });
  const item = group.locator('.activity-item').filter({ hasText: table.label });
  await expect(item).toBeVisible();
  await page.route(API + '/api/restaurants/demo/orders', (route) =>
    route.fulfill({ json: [] }),
  );
  await item.click();
  await expect(
    page.getByText('El elemento seleccionado ya no está disponible', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.locator('#main-content')).toBeFocused();
  await page
    .getByRole('button', { name: 'Mostrar sección sin selección', exact: true })
    .click();
  await expect(
    page.getByText('El elemento seleccionado ya no está disponible', {
      exact: false,
    }),
  ).toHaveCount(0);
});
