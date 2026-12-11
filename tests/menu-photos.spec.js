import { expect, test } from '@playwright/test';

const gestion = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const api = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const publicSite = 'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175);

test('la foto de un platillo se pone en Gestión y se ve en el menú de Zomak-Go', async ({
  page,
}) => {
  const credentials = { email: 'admin@demo.local', password: 'demo1234' };
  const session = await page.request.post(api + '/api/auth/login', {
    data: credentials,
  });
  expect(session.ok()).toBe(true);
  const headers = {
    Authorization: 'Bearer ' + (await session.json()).accessToken,
  };
  const [restaurant] = await (
    await page.request.get(api + '/api/restaurants', { headers })
  ).json();
  const dish = 'Platillo con foto E2E';
  const created = await page.request.post(
    api + '/api/restaurants/' + restaurant.id + '/products',
    {
      headers,
      data: { name: dish, category: 'Platillos', priceCents: 15000 },
    },
  );
  expect(created.ok()).toBe(true);

  // Gestión › Menú: la URL se escribe en el editor del producto.
  await page.goto(gestion + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill(credentials.email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  await page
    .locator('nav')
    .getByRole('button', { name: 'Menú', exact: true })
    .click();
  const row = page.locator('.list-row', { hasText: dish });
  await row.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Foto del platillo (URL)').fill('/favicon-light.svg');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(row.locator('img')).toHaveAttribute(
    'src',
    publicSite + '/favicon-light.svg',
  );

  // Zomak-Go: la foto reemplaza al ícono; los demás platillos siguen con ícono.
  await page.goto(publicSite + '/' + restaurant.slug);
  const item = page.locator('.go-dishes .menu-item', { hasText: dish });
  await expect(item.locator('.go-dish-art.is-photo img')).toHaveAttribute(
    'src',
    '/favicon-light.svg',
  );
  await expect(
    page
      .locator('.go-dishes .menu-item .go-dish-art:not(.is-photo) svg')
      .first(),
  ).toBeVisible();
});
