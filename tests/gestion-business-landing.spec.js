import { expect, test } from '@playwright/test';

const gestion = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const publicOrigin =
  'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175);

for (const width of [360, 1440]) {
  test(`la landing de negocios es la portada de Gestión a ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const externalFonts = [];
    page.on('request', (request) => {
      if (/fonts\.(googleapis|gstatic)\.com/.test(request.url()))
        externalFonts.push(request.url());
    });
    await page.goto(gestion);
    await expect(page.locator('.business-landing')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const secondSlide = page.getByRole('button', {
      name: 'Go to slide 2',
      exact: true,
    });
    await secondSlide.click();
    await expect(secondSlide).toHaveAttribute('aria-pressed', 'true');

    // «Begin» desliza hasta visión IA, gestión centralizada y plataforma pública.
    const accesses = page.getByRole('navigation', { name: 'Accesos' });
    await accesses.getByRole('link', { name: 'Begin' }).click();
    await expect(
      page.getByRole('heading', { name: 'AI-Powered vision' }),
    ).toBeInViewport();
    await expect(
      page.getByRole('heading', { name: 'Centralized Management' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Public platform' }),
    ).toBeVisible();

    // «Log in» lleva al acceso con credenciales.
    await accesses.getByRole('link', { name: 'Log in' }).click();
    await expect(page).toHaveURL(gestion + '/acceso');
    await expect(
      page.getByRole('heading', { name: 'Iniciar sesión' }),
    ).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    expect(externalFonts).toEqual([]);
  });
}

test('Zomak GO enlaza «Zomak para negocios» a Gestión y ya no muestra «Gestionar restaurante»', async ({
  page,
}) => {
  await page.goto(publicOrigin);
  await page.getByRole('button', { name: 'Menú', exact: true }).click();
  const menu = page.locator('#public-menu');
  await expect(
    menu.getByRole('link', { name: 'Zomak para negocios' }),
  ).toHaveAttribute('href', gestion);
  await expect(
    menu.getByRole('link', { name: 'Gestionar restaurante' }),
  ).toHaveCount(0);
  const legacy = await page.request.get(publicOrigin + '/business', {
    maxRedirects: 0,
  });
  expect(legacy.status()).toBe(307);
  expect(legacy.headers()['location']).toMatch(
    new RegExp('^' + gestion + '/?$'),
  );
});
