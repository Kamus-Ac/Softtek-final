import { expect, test } from '@playwright/test';
import { navigateWorkspace } from './workspace-navigation.js';

const gestion = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);

async function login(page) {
  await page.goto(gestion + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill('admin@demo.local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
}

test('Pedidos diferencia carga, fallo recuperable y una consulta vacía', async ({
  page,
}) => {
  await login(page);
  await expect(
    page.getByTestId('metric-orders').locator('.metric-value'),
  ).not.toHaveText('—');
  let attempt = 0;
  const { promise, resolve } = Promise.withResolvers();
  await page.route('**/api/restaurants/demo/orders', async (route) => {
    attempt += 1;
    if (attempt === 1) {
      await promise;
      await route.fulfill({
        status: 503,
        contentType: 'text/plain',
        body: 'unavailable',
      });
      return;
    }
    await route.fulfill({ json: [] });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await navigateWorkspace(page, 'Pedidos');
  await expect(
    page.getByText('Consultando pedidos', { exact: true }),
  ).toBeVisible();
  const skeleton = page.locator('.workspace-skeleton[data-shape="list"]');
  await expect(skeleton).toHaveAttribute('aria-hidden', 'true');
  await expect(skeleton.locator('span').first()).toHaveCSS(
    'animation-name',
    'none',
  );
  await expect(page.getByText('No hay pedidos registrados.')).toHaveCount(0);
  resolve();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'No fue posible consultar los pedidos',
  );
  await expect(page.getByText('No hay pedidos registrados.')).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Reintentar consulta', exact: true })
    .click();
  await expect(page.getByText('No hay pedidos registrados.')).toBeVisible();
  await expect(skeleton).toHaveCount(0);
});

test('un acceso rechazado explica qué revisar y conserva el correo', async ({
  page,
}) => {
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({ status: 401, json: { error: 'Invalid credentials' } }),
  );
  await page.goto(gestion + '/acceso');
  const email = page.getByLabel('Correo', { exact: true });
  await email.fill('admin@demo.local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'El correo o la contraseña no coinciden',
  );
  await expect(page.getByText('Invalid credentials')).toHaveCount(0);
  await expect(email).toHaveValue('admin@demo.local');
});

test('una dirección desconocida ofrece volver a Gestión', async ({ page }) => {
  const response = await page.goto(gestion + '/seccion-no-disponible');
  expect(response.status()).toBe(404);
  await expect(
    page.getByText('Esta dirección no corresponde a una sección de Gestión'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Volver a Gestión' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Un servicio optimizado para ti y tus clientes.',
    }),
  ).toBeVisible();
});

test('Gestión abre con la landing y el acceso lleva al resto de Gestión', async ({
  page,
}) => {
  await page.goto(gestion);
  await expect(
    page.getByRole('heading', {
      name: 'Un servicio optimizado para ti y tus clientes.',
    }),
  ).toBeVisible();
  await expect(page.getByLabel('Correo', { exact: true })).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Accesos' })
    .getByRole('link', { name: 'Iniciar sesión' })
    .click();
  await expect(page).toHaveURL(gestion + '/acceso');
  await expect(
    page.getByRole('heading', { name: 'Iniciar sesión' }),
  ).toBeVisible();
  await page.getByRole('link', { name: '← Volver al inicio' }).click();
  await expect(
    page.getByRole('link', { name: 'Entrar a Gestión' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Entrar a Gestión' }).click();
  await page.getByLabel('Correo', { exact: true }).fill('admin@demo.local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  await page.goto(gestion);
  await expect(page.locator('.workspace')).toBeVisible();
  await expect(page.locator('.landing')).toHaveCount(0);
});

test('una grabación no disponible deja de mostrar el esqueleto y ofrece reintentar', async ({
  page,
}) => {
  await login(page);
  const now = new Date().toISOString();
  await page.route(/\/vision\/recordings\?/, (route) =>
    route.fulfill({
      json: {
        since: now,
        until: now,
        retentionHours: 24,
        recordings: [
          {
            id: 'bloque-prueba',
            cameraId: 'camara-prueba',
            startedAt: now,
            endedAt: now,
            frames: 1,
            sizeBytes: 0,
          },
        ],
      },
    }),
  );
  await page.route('**/vision/recordings/bloque-prueba', (route) =>
    route.fulfill({
      status: 410,
      json: { error: 'El bloque superó el tiempo de conservación.' },
    }),
  );
  await navigateWorkspace(page, 'Visión y zonas');
  const recordings = page.getByRole('region', {
    name: 'Grabaciones',
    exact: true,
  });
  await recordings.getByRole('button', { name: 'Ver', exact: true }).click();
  await expect(recordings.getByRole('alert')).toContainText(
    'El bloque superó el tiempo de conservación.',
  );
  await expect(
    recordings.getByText('Preparando la reproducción', { exact: true }),
  ).toHaveCount(0);
  await expect(
    recordings.getByRole('button', {
      name: 'Reintentar reproducción',
      exact: true,
    }),
  ).toBeVisible();
});

test('el corte de caja muestra su carga y reintenta el informe de la misma fecha', async ({
  page,
}) => {
  await login(page);
  let attempt = 0;
  const { promise, resolve } = Promise.withResolvers();
  await page.route(/\/reports\/cash-close\?date=/, async (route) => {
    if (++attempt === 1) {
      await promise;
      await route.fulfill({
        status: 503,
        json: { error: 'El corte de caja no está disponible en este momento.' },
      });
    } else await route.continue();
  });
  await navigateWorkspace(page, 'Reportes');
  const close = page.getByRole('region', {
    name: 'Corte de caja',
    exact: true,
  });
  await expect(
    close.getByText('Preparando el corte de caja', { exact: true }),
  ).toBeVisible();
  await expect(
    close.locator('.workspace-skeleton[data-shape="chart"]'),
  ).toBeVisible();
  const day = await close.getByLabel('Día').inputValue();
  resolve();
  await expect(close.getByRole('alert')).toContainText(
    'No se pudo consultar el corte de caja',
  );
  await close
    .getByRole('button', { name: 'Reintentar informe', exact: true })
    .click();
  await expect(close.getByLabel('Día')).toHaveValue(day);
  await expect(
    close.getByRole('figure', { name: 'Ventas cerradas por hora' }),
  ).toBeVisible();
});
