import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
// Use the app's pinned renderer for projection math, not a second dependency.
const { PerspectiveCamera, Vector3 } = createRequire(
  new URL('../apps/gestion/package.json', import.meta.url),
)('three');
const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const path = API + '/api/restaurants/demo';

let setupAccessToken;
async function fixtureHeaders(request) {
  if (!setupAccessToken) {
    const response = await request.post(API + '/api/auth/login', {
      data: { email: 'admin@demo.local', password: 'demo1234' },
    });
    expect(response.ok()).toBe(true);
    setupAccessToken = (await response.json()).accessToken;
  }
  return { authorization: 'Bearer ' + setupAccessToken };
}

async function login(page) {
  await page.goto(GESTION + '/acceso');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Abrir menú', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Mesas', exact: true })
    .click();
  await expect(page.locator('.tables .table')).toHaveCount(6);
}
async function saveLayout(request) {
  const headers = await fixtureHeaders(request);
  const current = await (
    await request.get(path + '/floor-layout', { headers })
  ).json();
  const response = await request.put(path + '/floor-layout', {
    headers,
    data: {
      schemaVersion: 1,
      expectedRevision: current.revision,
      units: 'm',
      areas: [
        {
          id: 'main',
          name: 'Salón de prueba',
          width: 10,
          depth: 8,
          tables: [
            {
              tableId: 't1',
              x: 2,
              z: 2,
              width: 1.4,
              depth: 1.4,
              rotation: 0,
              shape: 'round',
            },
            {
              tableId: 't2',
              x: 6,
              z: 4,
              width: 1.8,
              depth: 0.8,
              rotation: 30,
              shape: 'rectangle',
            },
          ],
        },
      ],
    },
  });
  expect(response.ok()).toBeTruthy();
}

test('sin distribución guardada muestra una cuadrícula automática, no el plano de la cámara', async ({
  page,
  request,
}) => {
  await login(page);
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  const canvas = page.getByRole('img', {
    name: 'Plano superior de Salón (distribución automática)',
    exact: true,
  });
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  await expect(
    page.getByText('Distribución automática: aún no se ha guardado un plano.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.locator('.tables .table')).toHaveCount(6);
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  await expect(
    page.getByRole('img', {
      name: 'Plano 3D de Salón (distribución automática)',
      exact: true,
    }),
  ).toHaveAttribute('data-ready', 'true');
  // La cuadrícula es solo de lectura: no se guarda hasta editarla.
  const headers = await fixtureHeaders(request);
  const layout = await (
    await request.get(path + '/floor-layout', { headers })
  ).json();
  expect(layout.areas).toEqual([]);
});

test('plano ortográfico usa distribución SQL, conserva lista y abre ficha', async ({
  page,
  request,
}, testInfo) => {
  await saveLayout(request);
  await login(page);
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  const canvas = page.getByRole('img', {
    name: 'Plano superior de Salón de prueba',
    exact: true,
  });
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('.tables .table')).toHaveCount(6);
  for (const name of ['Acercar plano', 'Alejar plano', 'Centrar plano'])
    await page.getByRole('button', { name, exact: true }).click();
  await page.screenshot({
    path: testInfo.outputPath('plano-2d.png'),
    fullPage: true,
  });
  const box = await canvas.boundingBox();
  const aspect = box.width / box.height;
  const span = Math.max(10, 12 / aspect);
  await canvas.click({
    position: {
      x: (0.5 - 3 / (span * aspect)) * box.width,
      y: (0.5 - 2 / span) * box.height,
    },
  });
  await expect(page.getByRole('dialog')).toContainText('Mesa 1');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cerrar', exact: true })
    .click();
  await page.locator('[data-action="table-detail"][data-id="t1"]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('sin WebGL mantiene consulta accesible y acciones de la lista', async ({
  page,
  request,
}) => {
  await saveLayout(request);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : original.call(this, type, ...args);
    };
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(GESTION + '/acceso');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Mesas', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await expect(
    page.getByText('WebGL 2 no está disponible.', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('.tables .table')).toHaveCount(6);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator('[data-action="table-detail"][data-id="t1"]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('edita áreas, posición y capacidad sin arrastrar, guarda y recupera', async ({
  page,
  request,
}) => {
  await saveLayout(request);
  await login(page);
  await page
    .getByRole('button', { name: 'Editar distribución', exact: true })
    .click();
  const editor = page.getByRole('form', {
    name: 'Editor de distribución',
    exact: true,
  });
  await editor
    .getByLabel('Nombre del área', { exact: true })
    .fill('Salón editado');
  await editor
    .getByRole('combobox', { name: 'Mesa que editas', exact: true })
    .selectOption('t2');
  await editor.getByLabel('Centro X (m)', { exact: true }).fill('7');
  await editor.getByLabel('Rotación (grados)', { exact: true }).fill('60');
  await editor
    .getByRole('button', { name: 'Editar capacidad de mesa', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByLabel('Capacidad', { exact: true })
    .fill('5');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Guardar', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await editor
    .getByRole('button', { name: 'Añadir área', exact: true })
    .click();
  await editor
    .getByLabel('Nombre del área', { exact: true })
    .fill('Terraza edición');
  await editor.getByLabel('Ancho del área (m)', { exact: true }).fill('6');
  await editor.getByLabel('Fondo del área (m)', { exact: true }).fill('5');
  await editor
    .getByRole('combobox', { name: 'Área que editas', exact: true })
    .selectOption({ label: 'Salón editado' });
  await editor
    .getByRole('button', { name: 'Guardar distribución', exact: true })
    .click();
  await expect(editor).toHaveCount(0);
  await expect(
    page.getByRole('img', {
      name: 'Plano superior de Salón editado',
      exact: true,
    }),
  ).toHaveAttribute('data-ready', 'true');
  await page.reload();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Mesas', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Editar distribución', exact: true })
    .click();
  await expect(
    editor.getByLabel('Nombre del área', { exact: true }),
  ).toHaveValue('Salón editado');
  await editor
    .getByRole('combobox', { name: 'Mesa que editas', exact: true })
    .selectOption('t2');
  await expect(editor.getByLabel('Centro X (m)', { exact: true })).toHaveValue(
    '7',
  );
  await expect(
    editor.getByLabel('Rotación (grados)', { exact: true }),
  ).toHaveValue('60');
  await expect(editor).toContainText('Capacidad del catálogo: 5 personas');
  await editor
    .getByRole('button', { name: 'Descartar borrador', exact: true })
    .click();
});

test('borrador inválido o en conflicto no sobrescribe el plano guardado', async ({
  page,
  request,
}) => {
  await saveLayout(request);
  await login(page);
  await page
    .getByRole('button', { name: 'Editar distribución', exact: true })
    .click();
  const editor = page.getByRole('form', {
    name: 'Editor de distribución',
    exact: true,
  });
  await editor
    .getByRole('combobox', { name: 'Mesa que editas', exact: true })
    .selectOption('t1');
  await editor.getByLabel('Centro X (m)', { exact: true }).fill('0');
  await editor
    .getByRole('button', { name: 'Guardar distribución', exact: true })
    .click();
  await expect(editor.getByRole('alert')).toContainText('debe quedar dentro');
  await editor.getByLabel('Centro X (m)', { exact: true }).fill('3');
  await saveLayout(request);
  await editor
    .getByRole('button', { name: 'Guardar distribución', exact: true })
    .click();
  await expect(editor.getByRole('alert')).toContainText(
    'El plano cambió en otra sesión',
  );
  await expect(editor.getByLabel('Centro X (m)', { exact: true })).toHaveValue(
    '3',
  );
  await editor
    .getByRole('button', { name: 'Descartar borrador', exact: true })
    .click();
});

test('visita mantiene fecha tras recargar y distingue comensales desconocidos de cero', async ({
  page,
}) => {
  await login(page);
  await page.locator('[data-action="table-detail"][data-id="t6"]').click();
  await page.getByRole('button', { name: 'Ocupar mesa', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.locator('[data-action="table-detail"][data-id="t6"]').click();
  const region = page.getByRole('region', {
    name: 'Visita y tiempos de mesa',
    exact: true,
  });
  const count = region
    .locator('.visit-stats > div')
    .filter({ has: page.getByText('Comensales declarados', { exact: true }) })
    .locator('dd');
  await expect(count).toHaveText('Desconocido');
  await region.getByLabel('Comensales presentes', { exact: true }).fill('0');
  await region
    .getByRole('button', { name: 'Guardar comensales', exact: true })
    .click();
  await expect(count).toHaveText('0');
  await region.getByLabel('Comensales presentes', { exact: true }).fill('2');
  await region
    .getByRole('button', { name: 'Guardar comensales', exact: true })
    .click();
  await expect(count).toHaveText('2');
  const getVisit = () =>
    page.evaluate(async (api) => {
      const session = JSON.parse(localStorage.getItem('rp-session'));
      const state = await (
        await fetch(api + '/api/restaurants/demo/floor-state', {
          headers: { authorization: 'Bearer ' + session.accessToken },
        })
      ).json();
      return state.tables.find((table) => table.id === 't6').activeVisit;
    }, API);
  const before = await getVisit();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cerrar', exact: true })
    .click();
  await page.reload();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Mesas', exact: true })
    .click();
  await page.locator('[data-action="table-detail"][data-id="t6"]').click();
  await expect(count).toHaveText('2');
  const after = await getVisit();
  expect(after.id).toBe(before.id);
  expect(after.openedAt).toBe(before.openedAt);
  await page.getByRole('tab', { name: 'Cuenta', exact: true }).click();
  await page
    .getByRole('button', { name: 'Registrar cobro y liberar', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.locator('[data-action="table-detail"][data-id="t2"]').click();
  await expect(region).toContainText('Sin fecha');
  await expect(
    region.getByRole('button', {
      name: 'Guardar comensales',
      exact: true,
    }),
  ).toHaveCount(0);
});

test('bloqueo, limpieza y asignación se guardan sin cerrar la ficha ni ocupar la mesa', async ({
  page,
}) => {
  await login(page);
  const card = page.locator('[data-action="table-detail"][data-id="t6"]');
  await card.click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('tab', { name: 'Administración', exact: true })
    .click();
  const availability = dialog.getByRole('form', {
    name: 'Disponibilidad operativa',
    exact: true,
  });
  await availability
    .getByRole('combobox', { name: 'Disponibilidad de mesa', exact: true })
    .selectOption('blocked');
  await availability
    .getByLabel('Motivo de limpieza o bloqueo', { exact: true })
    .fill('Revisión de mobiliario');
  await availability
    .getByRole('button', { name: 'Guardar disponibilidad', exact: true })
    .click();
  await expect(availability).toContainText('Disponibilidad actualizada');
  await expect(dialog).toBeVisible();
  await expect(card).toContainText('Bloqueada');
  await expect(
    dialog.getByRole('button', { name: 'Ocupar mesa', exact: true }),
  ).toBeDisabled();
  await expect(
    dialog.getByRole('button', { name: 'Tomar pedido', exact: true }),
  ).toBeDisabled();
  await dialog.getByRole('tab', { name: 'Servicio', exact: true }).click();
  const assignment = dialog.getByRole('form', {
    name: 'Asignación de mesero',
    exact: true,
  });
  await assignment
    .getByRole('combobox', { name: 'Mesero asignado', exact: true })
    .selectOption('u-waiter');
  await assignment
    .getByRole('button', { name: 'Guardar asignación', exact: true })
    .click();
  await expect(assignment).toContainText('Responsable actualizado');
  await expect(dialog).toBeVisible();
  await expect(card).toContainText('Mesero Demo');
  await dialog
    .getByRole('tab', { name: 'Administración', exact: true })
    .click();
  await availability
    .getByRole('combobox', { name: 'Disponibilidad de mesa', exact: true })
    .selectOption('cleaning');
  await availability
    .getByRole('button', { name: 'Guardar disponibilidad', exact: true })
    .click();
  await expect(card).toContainText('En limpieza');
  await availability
    .getByRole('combobox', { name: 'Disponibilidad de mesa', exact: true })
    .selectOption('ready');
  await availability
    .getByRole('button', { name: 'Guardar disponibilidad', exact: true })
    .click();
  await expect(card).not.toContainText('En limpieza');
  await expect(card).toContainText('Libre');
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
});

async function prepare3D(request) {
  await saveLayout(request);
  const headers = await fixtureHeaders(request);
  let state = await (
    await request.get(path + '/floor-state', { headers })
  ).json();
  if (!state.tables.find((table) => table.id === 't1').activeVisit) {
    expect(
      (await request.post(path + '/tables/t1/occupy', { headers })).ok(),
    ).toBeTruthy();
    state = await (
      await request.get(path + '/floor-state', { headers })
    ).json();
  }
  const visit = state.tables.find((table) => table.id === 't1').activeVisit;
  expect(
    (
      await request.patch(path + '/floor-visits/' + visit.id, {
        headers,
        data: { guestCount: 2 },
      })
    ).ok(),
  ).toBeTruthy();
  return {
    headers,
    layout: await (
      await request.get(path + '/floor-layout', { headers })
    ).json(),
  };
}

test('vistas 2D y 3D comparten plano y conteo, respetando reducción de movimiento', async ({
  page,
  request,
}, testInfo) => {
  const prepared = await prepare3D(request);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(page);
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  const canvas = page.getByRole('img', {
    name: 'Plano 3D de Salón de prueba',
    exact: true,
  });
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('.service-visual-legend svg')).toHaveCount(7);
  expect(
    Number(await canvas.getAttribute('data-total-signals')),
  ).toBeGreaterThan(0);
  await expect(canvas).toHaveAttribute('data-guest-figures', '2');
  await expect(canvas).toHaveAttribute('data-motion', 'reduced');
  await expect(canvas).toHaveAttribute('data-animation-frames', '0');
  await expect(canvas).toHaveAttribute(
    'data-scene-style',
    'restaurant-diorama',
  );
  expect(
    Number(await canvas.getAttribute('data-chair-figures')),
  ).toBeGreaterThanOrEqual(2);
  expect(Number(await canvas.getAttribute('data-draw-calls'))).toBeLessThan(30);
  const position = await canvas.getAttribute('data-camera-position');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.65, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(canvas).not.toHaveAttribute('data-camera-position', position);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page
      .getByRole('button', { name: 'Centrar plano', exact: true })
      .click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('plano-3d-' + width + '.png'),
      fullPage: true,
    });
  }
  await page
    .getByRole('combobox', { name: 'Globo informativo de mesa', exact: true })
    .selectOption('t1');
  await page
    .getByRole('button', { name: 'Ubicar siguiente en 3D', exact: true })
    .click();
  await expect(canvas).toHaveAttribute('data-detail-table', 't1');
  await page
    .getByRole('combobox', { name: 'Globo informativo de mesa', exact: true })
    .selectOption('');
  await page
    .getByRole('button', { name: 'Centrar plano', exact: true })
    .click();
  const area = prepared.layout.areas[0];
  // Select both instanced tabletop shapes through their actual screen positions.
  for (const [index, placement] of area.tables.entries()) {
    const box = await canvas.boundingBox();
    const camera = new PerspectiveCamera(45, box.width / box.height, 0.1, 1000);
    camera.position.fromArray(
      (await canvas.getAttribute('data-camera-position'))
        .split(',')
        .map(Number),
    );
    camera.lookAt(area.width / 2, 0, area.depth / 2);
    camera.updateMatrixWorld();
    const point = new Vector3(placement.x, 0.9, placement.z).project(camera);
    await canvas.click({
      position: {
        x: ((point.x + 1) * box.width) / 2,
        y: ((1 - point.y) * box.height) / 2,
      },
    });
    await expect(page.getByRole('dialog')).toContainText('Mesa ' + (index + 1));
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Cerrar', exact: true })
      .click();
  }
  await page.getByRole('button', { name: 'Vista 2D', exact: true }).click();
  await expect(
    page.getByRole('img', {
      name: 'Plano superior de Salón de prueba',
      exact: true,
    }),
  ).toHaveAttribute('data-ready', 'true');
  const after = await (
    await request.get(path + '/floor-layout', { headers: prepared.headers })
  ).json();
  expect(after).toEqual(prepared.layout);
});

test('3D recupera el visor tras pérdida gráfica y reconexión', async ({
  page,
  request,
  context,
}) => {
  await prepare3D(request);
  await login(page);
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  const canvas = page.getByRole('img', {
    name: 'Plano 3D de Salón de prueba',
    exact: true,
  });
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  await canvas.evaluate((element) =>
    element
      .getContext('webgl2')
      .getExtension('WEBGL_lose_context')
      .loseContext(),
  );
  await expect(
    page.getByText('Se perdió el contexto gráfico.', { exact: false }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Ocultar plano 3D', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Mostrar plano 3D', exact: true })
    .click();
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  await context.setOffline(true);
  await expect(
    page.getByText('Sin conexión: consulta la lista guardada.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.locator('.tables .table')).toHaveCount(6);
  await context.setOffline(false);
  await expect(canvas).toHaveAttribute('data-ready', 'true');
});

test.describe('entrada táctil', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 800 } });
  test('permite cambiar de vista y usar zoom con controles táctiles', async ({
    page,
    request,
  }) => {
    await prepare3D(request);
    await login(page);
    await page
      .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
      .tap();
    await page.getByRole('button', { name: 'Vista 3D', exact: true }).tap();
    await expect(
      page.getByRole('img', {
        name: 'Plano 3D de Salón de prueba',
        exact: true,
      }),
    ).toHaveAttribute('data-ready', 'true');
    await page
      .getByRole('button', { name: 'Acercar plano', exact: true })
      .tap();
    await page.getByRole('button', { name: 'Alejar plano', exact: true }).tap();
    await page
      .getByRole('button', { name: 'Centrar plano', exact: true })
      .tap();
    await page
      .getByRole('button', { name: 'Ocultar etiquetas', exact: true })
      .tap();
    await page.locator('[data-action="table-detail"][data-id="t1"]').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});

test('presupuesto de render con fixture explícita de 100 mesas', async ({
  page,
}, testInfo) => {
  const now = new Date().toISOString();
  const tables = Array.from({ length: 100 }, (_, index) => ({
    id: 'perf-' + index,
    label: 'Mesa ' + index,
    seats: 4,
    status: 'occupied',
    occupiedAt: now,
    lastServiceAt: null,
    availability: 'ready',
    reason: '',
    assignedWaiterId: null,
    assignedWaiterName: null,
    controlRevision: 0,
    activeOrders: 1,
    activeVisit: {
      id: 'visit-' + index,
      openedAt: now,
      firstServiceAt: null,
      guestCount: 2,
      guestSource: 'manual',
      guestUpdatedAt: now,
    },
  }));
  await page.route(path + '/tables', (route) =>
    route.fulfill({ json: tables }),
  );
  await page.route(path + '/floor-state', (route) =>
    route.fulfill({ json: { schemaVersion: 1, serverNow: now, tables } }),
  );
  await page.route(path + '/floor-layout', (route) =>
    route.fulfill({
      json: {
        schemaVersion: 1,
        units: 'm',
        revision: 1,
        updatedAt: now,
        areas: [
          {
            id: 'performance',
            name: 'Fixture de rendimiento',
            width: 36,
            depth: 36,
            tables: tables.map((table, index) => ({
              tableId: table.id,
              x: 1 + (index % 10) * 3.5,
              z: 1 + Math.floor(index / 10) * 3.5,
              width: 1.2,
              depth: 1.2,
              rotation: 0,
              shape: 'round',
            })),
          },
        ],
      },
    }),
  );
  await page.goto(GESTION + '/acceso');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Mesas', exact: true })
    .click();
  await expect(page.locator('.tables .table')).toHaveCount(100);
  const started = Date.now();
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  const canvas = page.getByRole('img', {
    name: 'Plano 3D de Fixture de rendimiento',
    exact: true,
  });
  await expect(canvas).toHaveAttribute('data-ready', 'true', {
    timeout: 20000,
  });
  await expect(canvas).toHaveAttribute('data-guest-figures', '200');
  const calls = Number(await canvas.getAttribute('data-draw-calls'));
  expect(calls).toBeLessThan(350);
  await testInfo.attach('presupuesto-render', {
    body: JSON.stringify({
      fixture: true,
      tables: 100,
      avatars: 200,
      drawCalls: calls,
      startupMs: Date.now() - started,
    }),
    contentType: 'application/json',
  });
});
