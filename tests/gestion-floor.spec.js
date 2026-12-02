import { test, expect } from '@playwright/test';
const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const path = API + '/api/restaurants/demo';

async function login(page) {
  await page.goto(GESTION);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Mesas', exact: true })
    .click();
  await expect(page.locator('.tables .table')).toHaveCount(6);
}
async function saveLayout(request) {
  const session = await (
    await request.post(API + '/api/auth/login', {
      data: { email: 'admin@demo.local', password: 'demo1234' },
    })
  ).json();
  const headers = { authorization: 'Bearer ' + session.accessToken };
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

test('sin distribución guardada no se inventa el plano de la cámara', async ({
  page,
}) => {
  await login(page);
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await expect(
    page.getByText('Todavía no hay una distribución configurada.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.locator('.tables .table')).toHaveCount(6);
  await expect(page.locator('canvas')).toHaveCount(0);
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
  await page.goto(GESTION);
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
