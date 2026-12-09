import { test, expect } from '@playwright/test';
import { navigateWorkspace, openAccount } from './workspace-navigation.js';

const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);

async function login(page, email) {
  await page.goto(GESTION + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
}

const sections = (page) =>
  page.getByRole('navigation', { name: 'Secciones de configuración' });

test('gerencia consulta su cuenta y guarda apariencia y perfil del restaurante', async ({
  page,
}) => {
  await login(page, 'admin@demo.local');
  await navigateWorkspace(page, 'Configuración');
  await expect(
    page.getByRole('heading', { name: 'Mi cuenta', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('admin@demo.local', { exact: true }),
  ).toBeVisible();

  await sections(page).getByRole('button', { name: 'Apariencia' }).click();
  await page.getByLabel('Tema').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await navigateWorkspace(page, 'Configuración');
  await sections(page).getByRole('button', { name: 'Apariencia' }).click();
  await page.getByLabel('Tema').selectOption('system');

  await sections(page)
    .getByRole('button', { name: 'Restaurante', exact: true })
    .click();
  const profile = page.getByRole('region', { name: 'Perfil del restaurante' });
  await expect(
    profile.getByRole('group', { name: 'Información pública' }),
  ).toBeVisible();
  await expect(
    profile.getByRole('group', { name: 'Horario y atención' }),
  ).toBeVisible();
  const save = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      response.url().includes('/api/restaurants/'),
  );
  await profile.getByRole('button', { name: 'Guardar configuración' }).click();
  expect((await save).ok()).toBe(true);
});

test('cocina tiene acceso móvil a ayuda, soporte y documentos', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await login(page, 'cocina@demo.local');
  await (
    await openAccount(page)
  )
    .getByRole('button', { name: 'Ayuda y soporte' })
    .click();
  await expect(
    sections(page).getByRole('button', { name: 'Restaurante', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Soporte', exact: true }),
  ).toBeVisible();
  await page.getByText('¿Dónde reviso un pedido?').click();
  await expect(
    page.getByRole('button', { name: 'Ir a Pedidos' }),
  ).toBeVisible();
  await expect(
    page.getByText('¿Dónde consulto las ventas del día?'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Copiar resumen' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Resumen copiado.' }),
  ).toBeVisible();
  await sections(page)
    .getByRole('button', { name: 'Términos y privacidad' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Términos de uso' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Aviso de privacidad' }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('Configuración abre cada apartado arriba y mantiene el menú a la vista al desplazarse', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await login(page, 'admin@demo.local');
  await navigateWorkspace(page, 'Configuración');
  const menu = sections(page);
  await menu.getByRole('button', { name: 'Restaurante', exact: true }).click();
  await expect(page.locator('#entity-restaurant')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const menuTop = (await menu.boundingBox()).y;
  await page.evaluate(() => window.scrollTo(0, 180));
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  await expect
    .poll(async () => (await menu.boundingBox()).y)
    .toBeCloseTo(menuTop);

  await menu
    .getByRole('button', { name: 'Ayuda y soporte', exact: true })
    .click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.setViewportSize({ width: 390, height: 640 });
  await menu.getByRole('button', { name: 'Restaurante', exact: true }).click();
  await expect(page.locator('#entity-restaurant')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});
