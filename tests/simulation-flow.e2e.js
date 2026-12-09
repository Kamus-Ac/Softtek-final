import { test, expect } from '@playwright/test';
import {
  navigateWorkspace as nav,
  openAccount,
} from './workspace-navigation.js';

const GESTION = 'http://127.0.0.1:15184';
const PUBLIC = 'http://127.0.0.1:15185';
const API = 'http://127.0.0.1:13151';
async function login(page, email = 'admin@simulation.test') {
  await page.goto(GESTION + '/acceso');
  await expect(page.getByLabel('Entorno de simulación')).toBeVisible();
  await page.getByLabel('Correo', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
}

test('recorre datos precargados, pedido-cocina-cobro y reserva pública', async ({
  page,
  context,
}, testInfo) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await expect(
    page.getByRole('heading', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await page.getByText('Recorrido de simulación', { exact: true }).click();
  await expect(
    page.getByLabel('Entorno de simulación').getByText('No implementado'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir Mesas', exact: true }).click();
  await expect(page.locator('.tables .table')).toHaveCount(10);
  await page.locator('[data-action="table-detail"][data-id="sim-t1"]').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Tomar pedido', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Añadir Tacos de setas', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Guardar', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await nav(page, 'Cocina');
  const order = page.locator('.order-card').filter({ hasText: 'Mesa 1' });
  await order.getByRole('button', { name: 'Preparar', exact: true }).click();
  await order
    .getByRole('button', { name: 'Listo para entregar', exact: true })
    .click();
  await order
    .getByRole('button', { name: 'Marcar entregado', exact: true })
    .click();
  await nav(page, 'Mesas');
  await page.locator('[data-action="table-detail"][data-id="sim-t1"]').click();
  await page.getByRole('tab', { name: 'Cuenta', exact: true }).click();
  await page
    .getByRole('button', { name: 'Solicitar cuenta', exact: true })
    .click();
  await page.locator('[data-action="table-detail"][data-id="sim-t1"]').click();
  await page.getByRole('tab', { name: 'Cuenta', exact: true }).click();
  await page
    .getByRole('button', { name: 'Registrar cobro y liberar', exact: true })
    .click();
  await expect(
    page.locator('[data-action="table-detail"][data-id="sim-t1"]'),
  ).toContainText('Libre');
  const visitor = await context.newPage();
  await visitor.goto(PUBLIC + '/la-terraza-simulacion');
  await expect(
    visitor.getByRole('heading', {
      name: 'La Terraza · Simulación',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    visitor
      .frameLocator('#digital-page')
      .getByRole('heading', { name: 'La Terraza', exact: true }),
  ).toBeVisible();
  await expect(visitor.locator('.menu-item')).toHaveCount(6);
  await visitor
    .getByLabel('Fecha', { exact: true })
    .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  await visitor
    .getByRole('button', { name: 'Consultar disponibilidad' })
    .click();
  await visitor.getByLabel('Tu nombre').fill('Recorrido de prueba');
  await visitor
    .getByLabel('Correo de confirmación')
    .fill('recorrido@simulation.test');
  await visitor.getByRole('checkbox').check();
  await visitor.getByRole('button', { name: 'Confirmar reserva' }).click();
  await expect(
    visitor.getByRole('heading', { name: 'Reserva confirmada', exact: true }),
  ).toBeVisible();
  await nav(page, 'Reservas');
  await expect(page.locator('#reservation-list')).toContainText(
    'Recorrido de prueba',
  );
  await nav(page, 'Correos');
  await expect(page.locator('#view')).toContainText(
    'recorrido@simulation.test',
  );
  await visitor.getByRole('button', { name: 'Cancelar mi reserva' }).click();
  for (const label of [
    'Menú',
    'Equipo',
    'Configuración',
    'Reportes',
    'Alertas',
    'Visión y zonas',
  ]) {
    await nav(page, label);
    await expect(page.locator('#view')).not.toBeEmpty();
  }
  await page.getByText('Simulación sin cámara', { exact: false }).click();
  await expect(page.locator('#frame-image')).toBeVisible();
  await nav(page, 'Página digital');
  await expect(page.locator('#gjs iframe.gjs-frame')).toBeVisible();
  await page
    .getByRole('button', { name: 'Guardar borrador', exact: true })
    .click();
  await expect(page.locator('#toast')).toHaveText('Borrador guardado');
  await page.screenshot({
    path: testInfo.outputPath('editor-simulacion.png'),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test('plano precargado y guía se adaptan a móvil, tablet y escritorio', async ({
  page,
}, testInfo) => {
  await login(page);
  await nav(page, 'Mesas');
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'Plano 3D de Salón principal', exact: true }),
  ).toHaveAttribute('data-ready', 'true');
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('simulacion-' + width + '.png'),
      fullPage: true,
    });
  }
});

test('cuentas precargadas conservan permisos y reservas de cliente', async ({
  browser,
}) => {
  for (const [email, section] of [
    ['mesero@simulation.test', 'Mesas'],
    ['cocina@simulation.test', 'Cocina'],
    ['plataforma@simulation.test', 'Restaurantes'],
  ]) {
    const page = await browser.newPage();
    await login(page, email);
    await expect(
      page.getByRole('heading', { name: section, exact: true }),
    ).toBeVisible();
    if (email !== 'plataforma@simulation.test') {
      await nav(page, 'Configuración');
      await expect(
        page.getByRole('heading', { name: 'Perfil del restaurante' }),
      ).toHaveCount(0);
      await expect(
        (await openAccount(page)).getByRole('button', {
          name: 'Cerrar sesión',
          exact: true,
        }),
      ).toBeVisible();
    }
    await page.close();
  }
  const customer = await browser.newPage();
  await customer.goto(PUBLIC + '/cuenta');
  const signIn = customer.locator('form').filter({
    has: customer.getByRole('button', { name: 'Entrar', exact: true }),
  });
  await signIn
    .getByLabel('Correo', { exact: true })
    .fill('cliente@simulation.test');
  await signIn.getByLabel('Contraseña', { exact: true }).fill('simula1234');
  await signIn.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(
    customer.getByRole('heading', { name: 'Mis reservas', exact: true }),
  ).toBeVisible();
  await expect(customer.locator('.reservation-row')).toHaveCount(1);
  await customer.close();
});

test('muestra visual de Resumen conserva datos, accesos y alcance de estilos', async ({
  page,
}, testInfo) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await expect(
    page.getByTestId('metric-occupancy').locator('.metric-value'),
  ).not.toHaveText('—');
  await expect(page.locator('.dashboard-shell')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Cada mesa cuenta', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Servicio en marcha', exact: true }),
  ).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('resumen-muestra-' + width + '.png'),
      fullPage: true,
    });
    await page.screenshot({
      path: testInfo.outputPath('resumen-portada-' + width + '.png'),
    });
  }
  await page.getByRole('button', { name: 'Nuevo pedido', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancelar', exact: true })
    .click();
  await page.getByTestId('metric-occupancy').getByRole('button').click();
  await expect(page.locator('.dashboard-shell')).toHaveCount(0);
  await nav(page, 'Resumen');
  await expect(page.locator('.dashboard-shell')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Mesas prioriza servicio, confirma observaciones y entrega sin cambiar de sección', async ({
  page,
  request,
}, testInfo) => {
  const session = await (
    await request.post(API + '/api/auth/login', {
      data: {
        email: 'admin@simulation.test',
        password: 'simula1234',
      },
    })
  ).json();
  const headers = { authorization: 'Bearer ' + session.accessToken };
  const base = API + '/api/restaurants/sim-brandon';
  const load = async () =>
    (await request.get(base + '/floor-state', { headers })).json();
  async function order(tid) {
    const response = await request.post(base + '/orders', {
      headers,
      data: { tableId: tid, items: [{ productId: 'sim-p1', quantity: 1 }] },
    });
    expect(response.status()).toBe(201);
    return response.json();
  }
  async function deliver(row) {
    const statuses =
      row.status === 'new'
        ? ['preparing', 'ready', 'served']
        : row.status === 'preparing'
          ? ['ready', 'served']
          : row.status === 'ready'
            ? ['served']
            : [];
    for (const status of statuses)
      expect(
        (
          await request.patch(base + '/orders/' + row.id, {
            headers,
            data: { status },
          })
        ).ok(),
      ).toBe(true);
  }
  async function meal(tid, phase) {
    const table = (await load()).tables.find((row) => row.id === tid);
    expect(
      (
        await request.patch(
          base + '/floor-visits/' + table.activeVisit.id + '/meal',
          {
            headers,
            data: {
              phase,
              expectedRevision: table.activeVisit.meal?.revision || 0,
            },
          },
        )
      ).ok(),
    ).toBe(true);
  }
  await deliver(await order('sim-t1'));
  await meal('sim-t1', 'finishing');
  for (const row of (await load()).tables.find((row) => row.id === 'sim-t4')
    .serviceOrders)
    await deliver(row);
  await meal('sim-t4', 'dining');
  await deliver(await order('sim-t3')); // other order on t3 remains pending
  await login(page);
  await nav(page, 'Mesas');
  const next = page.getByRole('region', {
    name: 'Siguiente acción sugerida',
    exact: true,
  });
  await expect(next).toContainText('Mesa 2');
  await expect(page.locator('[data-id="sim-t3"]')).toContainText(
    'Falta entregar',
  );
  await expect(page.locator('[data-id="sim-t4"]')).toContainText('Comiendo');
  await expect(page.locator('[data-id="sim-t1"]')).toContainText('Terminando');
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'Plano 3D de Salón principal', exact: true }),
  ).toHaveAttribute('data-ready', 'true');
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('mesas-servicio-' + width + '.png'),
      fullPage: true,
    });
  }
  await next.getByRole('button', { name: 'Tomar pedido', exact: true }).click();
  // The shortcut must preserve the suggested table instead of the first option.
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(
    page
      .getByRole('dialog')
      .getByRole('combobox', { name: 'Mesa', exact: true }),
  ).toHaveValue('sim-t2');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancelar', exact: true })
    .click();
  await order('sim-t2'); // first attention recorded by actual order
  await expect(next).toContainText('Mesa 5');
  const readyIds = (await load()).tables
    .find((row) => row.id === 'sim-t5')
    .serviceOrders.filter((row) => row.status === 'ready')
    .map((row) => row.id);
  expect(readyIds).toHaveLength(1);
  await next
    .getByRole('button', { name: 'Confirmar entrega', exact: true })
    .click();
  await expect(page.locator('[data-id="sim-t5"]')).toContainText(
    'Entrega registrada',
  );
  await expect(page.locator('[data-id="sim-t3"]')).toContainText(
    'Falta entregar',
  );
  await page.locator('[data-id="sim-t5"]').click();
  const controls = page
    .getByRole('dialog')
    .getByLabel('Avance de comida confirmado por personal', { exact: true });
  await controls.getByRole('button', { name: 'Comiendo', exact: true }).click();
  await expect(
    controls.getByRole('button', { name: 'Comiendo', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cerrar', exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole('main', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await nav(page, 'Mesas');
  await expect(page.locator('[data-id="sim-t5"]')).toContainText('Comiendo');
  await page
    .getByLabel('Buscar mesa o responsable', { exact: true })
    .fill('Mesa 5');
  await expect(page.locator('.tables .table')).toHaveCount(1);
  await page.getByLabel('Buscar mesa o responsable', { exact: true }).fill('');
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  await expect(page.locator('.floor-canvas')).toHaveAttribute(
    'data-ready',
    'true',
  );
  await page.route('**/floor-state', (route) =>
    route.fulfill({ status: 503, body: 'Temporalmente no disponible' }),
  );
  await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await expect(page.getByLabel('Prioridades de servicio')).toContainText(
    'Datos anteriores o incompletos',
  );
  await expect(next.locator('.floor-primary')).toBeDisabled();
  await expect(page.locator('.floor-canvas')).toHaveAttribute(
    'data-motion',
    'paused',
  );
});

test('observaciones por lugar persisten y recoger platos no entrega ni cobra pedidos', async ({
  page,
  request,
}, testInfo) => {
  const session = await (
    await request.post(API + '/api/auth/login', {
      data: {
        email: 'admin@simulation.test',
        password: 'simula1234',
      },
    })
  ).json();
  const headers = { authorization: 'Bearer ' + session.accessToken };
  const base = API + '/api/restaurants/sim-brandon';
  let state = (
    await (await request.get(base + '/floor-state', { headers })).json()
  ).tables.find((row) => row.id === 'sim-t3');
  if (!state.serviceOrders.some((row) => row.status === 'served')) {
    const result = await (
      await request.post(base + '/orders', {
        headers,
        data: {
          tableId: 'sim-t3',
          items: [{ productId: 'sim-p1', quantity: 1 }],
        },
      })
    ).json();
    for (const status of ['preparing', 'ready', 'served'])
      expect(
        (
          await request.patch(base + '/orders/' + result.id, {
            headers,
            data: { status },
          })
        ).ok(),
      ).toBe(true);
  }
  const before = await (
    await request.get(base + '/orders', { headers })
  ).json();
  await login(page);
  await nav(page, 'Mesas');
  await page.locator('[data-action="table-detail"][data-id="sim-t3"]').click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByText('Lugares y platos · observación manual', { exact: true })
    .click();
  for (const [place, value] of [
    [1, 'eating'],
    [2, 'dirty'],
    [3, 'waiting'],
  ]) {
    const select = dialog.getByRole('combobox', {
      name: 'Lugar ' + place,
      exact: true,
    });
    await expect(select).toBeEnabled();
    await select.selectOption(value);
    await expect(select).toHaveValue(value);
  }
  await expect(
    dialog.getByRole('button', {
      name: 'Confirmar platos recogidos · 1',
      exact: true,
    }),
  ).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.locator('[data-id="sim-t3"]')).toContainText(
    'Recoger platos',
  );
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  const visual = page.getByRole('img', {
    name: 'Plano 3D de Salón principal',
    exact: true,
  });
  await expect(visual).toHaveAttribute('data-ready', 'true');
  await expect(visual).toHaveAttribute('data-plate-figures', '2');
  await expect(visual).toHaveAttribute('data-food-figures', '1');
  await expect(visual).toHaveAttribute('data-dirty-figures', '1');
  await expect(visual).toHaveAttribute('data-waiting-places', '1');
  await visual.scrollIntoViewIfNeeded();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(visual).toHaveAttribute('data-motion', 'running');
  await expect
    .poll(async () =>
      Number(await visual.getAttribute('data-animation-frames')),
    )
    .toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(visual).toHaveAttribute('data-motion', 'hidden');
  await visual.scrollIntoViewIfNeeded();
  await expect(visual).toHaveAttribute('data-motion', 'running');
  await page
    .getByRole('button', { name: 'Pausar animaciones', exact: true })
    .click();
  await expect(visual).toHaveAttribute('data-motion', 'paused');
  const frames = await visual.getAttribute('data-animation-frames');
  await page.waitForTimeout(150);
  expect(await visual.getAttribute('data-animation-frames')).toBe(frames);
  await page
    .getByRole('button', { name: 'Ocultar etiquetas', exact: true })
    .click();
  await expect(visual).toHaveAttribute('data-visible-signals', '0');
  await page
    .getByRole('button', { name: 'Mostrar etiquetas', exact: true })
    .click();
  await expect(page.locator('#toast')).toHaveCount(0);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await visual.scrollIntoViewIfNeeded();
    await expect
      .poll(async () =>
        Number(await visual.getAttribute('data-visible-signals')),
      )
      .toBeGreaterThan(0);
    const boxes = JSON.parse(await visual.getAttribute('data-signal-badges'));
    const bounds = await visual.boundingBox();
    for (const [index, box] of boxes.entries()) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.width);
      expect(box.y + box.height).toBeLessThanOrEqual(bounds.height);
      expect(
        boxes
          .slice(index + 1)
          .every(
            (other) =>
              box.x + box.width <= other.x ||
              other.x + other.width <= box.x ||
              box.y + box.height <= other.y ||
              other.y + other.height <= box.y,
          ),
      ).toBe(true);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('servicio-vivo-' + width + '.png'),
      fullPage: true,
    });
    await visual.screenshot({
      path: testInfo.outputPath('escena-viva-' + width + '.png'),
    });
    const first = boxes[0];
    await visual.click({
      position: { x: first.x + first.width / 2, y: first.y + first.height / 2 },
    });
    await expect(dialog).toContainText('Mesa ' + first.id.replace('sim-t', ''));
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Ampliar sala', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => !!document.fullscreenElement))
    .toBe(true);
  await visual.screenshot({
    path: testInfo.outputPath('escena-viva-ampliada.png'),
  });
  await page
    .getByRole('button', { name: 'Salir de pantalla completa', exact: true })
    .click();
  const badge = JSON.parse(await visual.getAttribute('data-signal-badges'))[0];
  await visual.click({
    position: { x: badge.x + badge.width / 2, y: badge.y + badge.height / 2 },
  });
  await expect(dialog).toContainText('Mesa ' + badge.id.replace('sim-t', ''));
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Globo informativo de mesa', exact: true })
    .selectOption('sim-t3');
  await expect(visual).toHaveAttribute('data-detail-table', 'sim-t3');
  await visual.screenshot({
    path: testInfo.outputPath('lugares-y-platos-cerca.png'),
  });
  await page
    .getByRole('combobox', { name: 'Globo informativo de mesa', exact: true })
    .selectOption('');
  await page
    .getByRole('button', { name: 'Centrar plano', exact: true })
    .click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page
    .getByRole('button', { name: 'Activar animaciones', exact: true })
    .click();
  await expect(visual).toHaveAttribute('data-motion', 'reduced');
  await page.reload();
  await expect(
    page.getByRole('main', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await nav(page, 'Mesas');
  await page.locator('[data-id="sim-t3"]').click();
  await dialog
    .getByText('Lugares y platos · observación manual', { exact: true })
    .click();
  await expect(
    dialog.getByRole('combobox', { name: 'Lugar 1', exact: true }),
  ).toHaveValue('eating');
  await dialog
    .getByRole('button', {
      name: 'Confirmar platos recogidos · 1',
      exact: true,
    })
    .click();
  await expect(
    dialog.getByRole('combobox', { name: 'Lugar 2', exact: true }),
  ).toHaveValue('clear');
  state = (
    await (await request.get(base + '/floor-state', { headers })).json()
  ).tables.find((row) => row.id === 'sim-t3');
  expect(
    state.activeVisit.visual.places.find((row) => row.place === 2).state,
  ).toBe('clear');
  expect(
    await (await request.get(base + '/orders', { headers })).json(),
  ).toEqual(before);
});
