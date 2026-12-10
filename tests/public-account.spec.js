import { test, expect } from '@playwright/test';

const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const PUBLIC = 'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175);
const tomorrow = () =>
  new Date(Date.now() + 86400000).toISOString().slice(0, 10);

test('registro de cliente en Zomak GO rellena la reserva y vuelve al restaurante', async ({
  page,
  request,
}) => {
  const email = 'lucia' + Date.now() + '@demo.local';
  await page.goto(PUBLIC + '/casa-demo');
  await page.getByRole('link', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(PUBLIC + '/cuenta?volver=%2Fcasa-demo');
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Crea tu cuenta', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Nombre', { exact: true }).fill('Lucía Prueba');
  await page.getByLabel('Correo', { exact: true }).fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill('secreta123');
  await page
    .getByRole('button', { name: 'Crear mi cuenta', exact: true })
    .click();
  await expect(page).toHaveURL(PUBLIC + '/casa-demo');
  await expect(page.getByRole('link', { name: 'Mi cuenta' })).toBeVisible();

  await page.getByLabel('Fecha', { exact: true }).fill(tomorrow());
  await page.getByRole('button', { name: 'Consultar disponibilidad' }).click();
  await expect(page.locator('.go-signed-in')).toContainText('Lucía Prueba');
  await expect(page.getByLabel('Tu nombre')).toHaveValue('Lucía Prueba');
  await expect(page.getByLabel('Correo de confirmación')).toHaveValue(email);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Confirmar reserva' }).click();
  await expect(
    page.getByRole('heading', { name: 'Reserva confirmada', exact: true }),
  ).toBeVisible();

  // La cuenta queda en la base: se puede volver a entrar con la contraseña.
  const login = await request.post(API + '/api/auth/login', {
    data: { email, password: 'secreta123' },
  });
  expect(login.ok()).toBe(true);
  expect((await login.json()).user).toMatchObject({
    name: 'Lucía Prueba',
    email,
    role: 'customer',
  });
});

test('iniciar sesión dentro del formulario de reserva rellena nombre y correo', async ({
  page,
}) => {
  await page.goto(PUBLIC + '/casa-demo');
  await page.getByLabel('Fecha', { exact: true }).fill(tomorrow());
  await page.getByRole('button', { name: 'Consultar disponibilidad' }).click();
  await expect(page.getByLabel('Tu nombre')).toHaveValue('');
  await page
    .getByRole('button', { name: 'Iniciar sesión o crear cuenta' })
    .click();
  const auth = page.locator('.go-account-prompt form');
  await auth.getByLabel('Correo', { exact: true }).fill('cliente@demo.local');
  await auth.getByLabel('Contraseña', { exact: true }).fill('demo1234');
  await auth.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Tu nombre')).toHaveValue('Cliente Demo');
  await expect(page.getByLabel('Correo de confirmación')).toHaveValue(
    'cliente@demo.local',
  );
  await page.getByRole('button', { name: 'No soy yo' }).click();
  await expect(page.getByLabel('Tu nombre')).toHaveValue('');
  await expect(
    page.getByRole('link', { name: 'Iniciar sesión' }),
  ).toBeVisible();
});
