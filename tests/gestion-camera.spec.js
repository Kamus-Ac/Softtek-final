import { test, expect } from '@playwright/test';

const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);

async function login(page) {
  await page.goto(GESTION + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill('admin@demo.local');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
}
const nav = (page, label) =>
  page.locator('nav').getByRole('button', { name: label, exact: true }).click();

test('la ocupación de la cámara aparece en Mesas y en Cocina', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/vision/tables-state', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ready',
        state: {
          capturedAt: new Date().toISOString(),
          counts: { tables: 2, occupied: 2, free: 0, unattended: 1 },
          tables: [
            {
              tableId: 't1',
              label: 'Mesa 1',
              state: 'unattended',
              customers: 3,
              waiters: 0,
              secondsSinceService: 135,
            },
            {
              tableId: 't2',
              label: 'Mesa 2',
              state: 'occupied',
              customers: 2,
              waiters: 1,
              secondsSinceService: 10,
            },
          ],
        },
      }),
    }),
  );
  await login(page);
  await nav(page, 'Mesas');
  const strip = page.getByRole('region', { name: 'Según la cámara' });
  await expect(strip).toContainText('2 de 2 mesas ocupadas · 1 sin atender');
  await expect(strip).toContainText(
    'Mesa 1 Sin atender · 3 personas · espera 2:15',
  );

  await nav(page, 'Cocina');
  await expect(page.locator('.camera-kitchen')).toContainText(
    'Mesa 1 espera 2:15',
  );
  expect(errors).toEqual([]);
});

test('sin señal de cámara Mesas lo indica', async ({ page }) => {
  await page.route('**/vision/tables-state', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ status: 'offline' }),
    }),
  );
  await login(page);
  await nav(page, 'Mesas');
  await expect(page.getByText('Cámara sin señal')).toBeVisible();
});
