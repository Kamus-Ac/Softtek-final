import { expect, test } from '@playwright/test';
import { navigateWorkspace } from './workspace-navigation.js';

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
  await page
    .getByLabel('Foto del platillo', { exact: true })
    .fill('/favicon-light.svg');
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

test('la portada y la foto de un platillo se suben como archivo desde Gestión', async ({
  page,
}) => {
  const credentials = { email: 'admin@demo.local', password: 'demo1234' };
  const session = await page.request.post(api + '/api/auth/login', {
    data: credentials,
  });
  const headers = {
    Authorization: 'Bearer ' + (await session.json()).accessToken,
  };
  const [restaurant] = await (
    await page.request.get(api + '/api/restaurants', { headers })
  ).json();
  const dish = 'Platillo con foto subida E2E';
  const created = await page.request.post(
    api + '/api/restaurants/' + restaurant.id + '/products',
    {
      headers,
      data: { name: dish, category: 'Platillos', priceCents: 12000 },
    },
  );
  expect(created.ok()).toBe(true);
  // PNG de 4×3 px generado en el navegador: Gestión lo reduce y convierte a WebP.
  await page.goto(gestion + '/acceso');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 3;
    const context = canvas.getContext('2d');
    context.fillStyle = '#f72b83';
    context.fillRect(0, 0, 4, 3);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const file = {
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  };
  const loaded = (image) =>
    expect
      .poll(() => image.evaluate((element) => element.naturalWidth))
      .toBeGreaterThan(0);

  await page.getByLabel('Correo', { exact: true }).fill(credentials.email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();

  // Menú › Editar: «Subir foto» guarda el archivo en la API y llena la URL.
  await page
    .locator('nav')
    .getByRole('button', { name: 'Menú', exact: true })
    .click();
  const row = page.locator('.list-row', { hasText: dish });
  await row.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Foto del platillo: archivo').setInputFiles(file);
  const dishUrl = page.getByLabel('Foto del platillo', { exact: true });
  await expect(dishUrl).toHaveValue(/^\/media\/[\w-]+\/[0-9a-f]{32}\.webp$/);
  const dishPath = await dishUrl.inputValue();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(row.locator('img')).toHaveAttribute(
    'src',
    publicSite + dishPath,
  );
  await loaded(row.locator('img'));

  // Configuración › Restaurante: portada subida igual.
  await navigateWorkspace(page, 'Configuración');
  await page
    .getByRole('navigation', { name: 'Secciones de configuración' })
    .getByRole('button', { name: 'Restaurante', exact: true })
    .click();
  await page
    .getByLabel('Foto de portada en Zomak-Go: archivo')
    .setInputFiles(file);
  const cover = page.getByLabel('Foto de portada en Zomak-Go', { exact: true });
  await expect(cover).toHaveValue(/^\/media\//);
  const coverPath = await cover.inputValue();
  await page
    .getByRole('button', { name: 'Guardar configuración', exact: true })
    .click();
  await expect(page.getByText('Configuración guardada')).toBeVisible();

  // Zomak-Go sirve /media/… desde la API (rewrite de la web pública).
  await page.goto(publicSite + '/' + restaurant.slug);
  const photo = page
    .locator('.go-dishes .menu-item', { hasText: dish })
    .locator('.go-dish-art.is-photo img');
  await expect(photo).toHaveAttribute('src', dishPath);
  await loaded(photo);
  const coverResponse = await page.request.get(publicSite + coverPath);
  expect(coverResponse.ok()).toBe(true);
  expect(coverResponse.headers()['content-type']).toMatch(/^image\//);
});
