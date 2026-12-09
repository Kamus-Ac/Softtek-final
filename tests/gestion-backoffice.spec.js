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

test('gerencia controla existencias en Menú y consulta el corte de caja', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);

  await nav(page, 'Menú');
  const row = page.locator('.stock-row', { hasText: 'Postre del día' });
  await expect(row).toContainText('Sin control');
  await row.getByLabel('Existencias').fill('40');
  await row.getByRole('button', { name: 'Controlar existencias' }).click();
  await expect(row).toContainText('Con existencias');
  await row.getByLabel('Existencias').fill('0');
  await row.getByRole('button', { name: 'Guardar' }).click();
  await expect(row).toContainText('Agotado');
  await row.getByRole('button', { name: 'Dejar sin control' }).click();
  await expect(row).toContainText('Sin control');

  await nav(page, 'Reportes');
  const service = page.locator('.service-report-root');
  await expect(
    service.getByRole('heading', { name: 'Servicio y visión' }),
  ).toBeVisible();
  await expect(service).toContainText('Primera atención promedio');
  await expect(
    service.getByRole('region', { name: 'Alertas del día' }),
  ).toBeVisible();
  const close = page.locator('.cash-close-root');
  await expect(
    close.getByRole('heading', { name: 'Corte de caja' }),
  ).toBeVisible();
  await expect(
    close.getByRole('region', { name: 'Cobros por método' }),
  ).toContainText('Efectivo');
  await close.getByLabel('Día').fill('2020-01-01');
  await expect(close).toContainText('Día 2020-01-01');
  await expect(
    close.getByRole('region', { name: 'Ventas por producto' }),
  ).toContainText('Sin ventas cerradas');
  const sales = close.getByRole('figure', { name: 'Ventas cerradas por hora' });
  await expect(sales).toContainText('Sin ventas cerradas este día');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' });
  const lightFill = await sales.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(sales).toBeVisible();
  expect(
    await sales.evaluate((node) => node.getBoundingClientRect().right),
  ).toBeLessThanOrEqual(390);
  expect(
    await sales.evaluate((node) => getComputedStyle(node).backgroundColor),
  ).not.toBe(lightFill);
  expect(errors).toEqual([]);
});
