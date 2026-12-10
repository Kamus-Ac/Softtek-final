import { expect, test } from '@playwright/test';

const gestion = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const api = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const publicSite = 'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175);
const slug = 'pb-cocina-sur';
const south = 'Cocina Sur PB';
const dish = 'Arroz del sur PB';

test('los widgets usan el catálogo y las reservas del restaurante seleccionado', async ({
  page,
  context,
}) => {
  page.setDefaultTimeout(7000);
  const credentials = { email: 'plataforma@demo.local', password: 'demo1234' };
  const session = await page.request.post(api + '/api/auth/login', {
    data: credentials,
  });
  expect(session.ok()).toBe(true);
  const headers = {
    Authorization: 'Bearer ' + (await session.json()).accessToken,
  };
  const create = await page.request.post(api + '/api/restaurants', {
    headers,
    data: {
      slug,
      name: south,
      city: 'Mérida',
      address: 'Calle del Sur',
      description: 'Cocina regional de temporada.',
    },
  });
  expect(create.ok()).toBe(true);
  const { id } = await create.json();
  const base = api + '/api/restaurants/' + id;
  const product = {
    name: dish,
    category: 'Especialidades',
    description: 'Con verduras',
    priceCents: 12300,
    imageUrl: '/favicon-light.svg',
    active: true,
  };
  const addProduct = await page.request.post(base + '/products', {
    headers,
    data: product,
  });
  expect(addProduct.ok()).toBe(true);
  const productId = (await addProduct.json()).id;
  const addTable = await page.request.post(base + '/tables', {
    headers,
    data: { label: 'Mesa PB', seats: 4 },
  });
  expect(addTable.ok()).toBe(true);

  const button = (name) => page.getByRole('button', { name, exact: true });
  const frame = page.locator('#gjs iframe.gjs-frame').contentFrame();
  const widget = (type) =>
    frame.locator(`[data-gjs-type="restaurant-${type}"]`);
  const traits = page.locator('#builder-traits');
  const selectRestaurant = (name) =>
    page
      .getByRole('combobox', { name: 'Restaurante', exact: true })
      .selectOption({ label: name });
  async function block(label) {
    await page.getByRole('searchbox', { name: 'Buscar bloques' }).fill(label);
    await page
      .locator('.gjs-block')
      .getByTitle(label, { exact: true })
      .or(page.locator(`.gjs-block[title="${label}"]`))
      .click();
  }

  await page.goto(gestion + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill(credentials.email);
  await button('Entrar').click();
  await selectRestaurant(south);
  await button('Página digital').click();
  await expect(
    frame.getByRole('heading', { name: 'Bienvenidos' }),
  ).toBeVisible();
  await button('Añadir plantilla de restaurante').click();
  await expect(frame.getByRole('heading', { name: south })).toBeVisible();
  await expect(
    frame.getByRole('heading', { name: 'Bienvenidos' }),
  ).toBeVisible();
  await expect(widget('menu')).toContainText(dish);
  // Gestión resuelve las rutas de fotos contra la web pública.
  await expect(
    widget('menu').locator('li.zomak-widget-dish img'),
  ).toHaveAttribute('src', publicSite + '/favicon-light.svg');
  const menuId = await widget('menu').getAttribute('id');
  await expect(widget('hours')).toContainText('09:00 a 23:00');
  await expect(widget('reservation')).toContainText('Reservar mesa');

  await widget('menu').click({ position: { x: 50, y: 30 } });
  await button('Ajustes').click();
  await traits.locator('input[type="text"]').first().fill('Carta del Sur');
  await traits.locator('input[type="text"]').first().press('Tab');
  await expect(
    widget('menu').getByRole('heading', { name: 'Carta del Sur' }),
  ).toBeVisible();
  await traits.locator('select').selectOption('list');
  await expect(widget('menu').locator('.zomak-widget-grid')).toHaveCount(0);
  await button('Estilos').click();
  await page
    .locator('#builder-styles [data-sector-title]')
    .getByText('Dimensiones y espaciado')
    .click();
  const width = page.locator('#builder-styles .gjs-sm-property__width input');
  await width.fill('420');
  await width.press('Tab');
  await expect(widget('menu')).toHaveCSS('width', '420px');
  await button('Ajustes').click();

  await block('Ubicación');
  await expect(widget('location')).toContainText('Calle del Sur');
  await block('Contacto del restaurante');
  await expect(widget('contact')).toContainText('Sin canales de contacto');
  await block('Disponibilidad');
  await expect(widget('availability')).toContainText('Selecciona fecha, hora');
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await widget('availability').click({ position: { x: 50, y: 30 } });
  const fields = traits.locator('input[type="text"]');
  for (const [index, value] of [
    [1, date],
    [2, '14:00'],
    [3, '2'],
  ]) {
    await fields.nth(index).fill(value);
    await fields.nth(index).press('Tab');
  }
  await expect(widget('availability')).toContainText(date);

  await button('Código').click();
  const mirror = page.locator('.CodeMirror:visible');
  const html = await mirror.evaluate((el) => el.CodeMirror.getValue());
  expect(html).toContain('builder-restaurant-widget');
  expect(html).not.toContain(dish);
  await mirror.locator('.CodeMirror-code').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText('<p>Intento de borrar widgets</p>');
  await button('Aplicar cambios').click();
  await expect(
    page.getByRole('region', { name: 'Modo Código' }).getByRole('alert'),
  ).toContainText('Conserva los ID');
  await mirror.locator('.CodeMirror-code').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(html + '<p>Editorial PB</p>');
  await button('Aplicar cambios').click();
  await expect(frame.getByText('Editorial PB')).toBeVisible();
  await expect(widget('menu')).toContainText('Carta del Sur');

  await button('Guardar borrador').click();
  await expect(page.locator('#toast')).toHaveText('Borrador guardado');
  const draft = await (
    await page.request.get(base + '/page', { headers })
  ).json();
  expect(JSON.stringify(draft.projectData)).toContain(
    '"type":"restaurant-menu"',
  );
  expect(JSON.stringify(draft.projectData)).not.toContain(dish);
  expect(draft.html).toContain('zomak-widget-v1-');
  await button('Volver a Gestión').click();
  await button('Página digital').click();
  await expect(widget('menu')).toContainText('Carta del Sur');
  await expect(widget('availability')).toContainText(date);
  await expect(widget('menu')).toHaveAttribute('id', menuId);
  await expect(widget('menu')).toHaveCSS('width', '420px');
  await button('Publicar página').click();
  await expect(page.locator('#editor-status')).toContainText('Publicada:');

  const visitor = await context.newPage();
  await visitor.goto(publicSite + '/' + slug);
  const iframe = visitor.locator('#digital-page');
  const digital = iframe.contentFrame();
  await expect(iframe).toHaveAttribute('sandbox', 'allow-same-origin');
  await expect(digital.getByText(dish, { exact: true })).toBeVisible();
  await expect(digital.locator('li.zomak-widget-dish img')).toHaveAttribute(
    'src',
    '/favicon-light.svg',
  );
  await expect(digital.getByText('$123.00', { exact: true })).toBeVisible();
  await expect(digital.locator('#' + menuId)).toHaveCSS('width', '420px');
  await expect(digital.getByText(/1 mesa disponible/)).toBeVisible();
  await visitor
    .getByRole('link', { name: 'Reservar mesa', exact: true })
    .click();
  await expect(visitor).toHaveURL(/#reservar$/);
  await expect(
    visitor.getByRole('button', { name: 'Consultar disponibilidad' }),
  ).toBeVisible();

  const update = await page.request.patch(base + '/products/' + productId, {
    headers,
    data: { ...product, priceCents: 21700 },
  });
  expect(update.ok()).toBe(true);
  await visitor.reload();
  await expect(digital.getByText('$217.00', { exact: true })).toBeVisible();

  await button('Volver a Gestión').click();
  await selectRestaurant('Casa Demo');
  await button('Página digital').click();
  await block('Menú dinámico');
  await expect(widget('menu')).toContainText('Tacos de temporada');
  await expect(widget('menu')).not.toContainText(dish);
  await button('Publicar página').click();
  await expect(page.locator('#editor-status')).toContainText('Publicada:');
  await visitor.goto(publicSite + '/casa-demo');
  await expect(
    digital.getByText('Tacos de temporada', { exact: true }),
  ).toBeVisible();
  await expect(digital.getByText(dish)).toHaveCount(0);
});
