import { expect, test } from '@playwright/test';

const publicOrigin =
  'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175);

for (const width of [360, 1440]) {
  test(`landing de negocios conserva carrusel y directorio con fuentes locales a ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const externalFonts = [];
    const fontRequests = [];
    page.on('request', (request) => {
      if (/fonts\.(googleapis|gstatic)\.com/.test(request.url()))
        externalFonts.push(request.url());
      if (request.resourceType() === 'font') fontRequests.push(request.url());
    });
    await page.goto(publicOrigin + '/business');
    await expect(page.locator('.business-landing')).toBeVisible();
    await expect(page.locator('header')).toHaveCount(1);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    const secondSlide = page.getByRole('button', {
      name: 'Go to slide 2',
      exact: true,
    });
    await secondSlide.click();
    await expect(secondSlide).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('button', { name: 'Go to slide 1', exact: true }),
    ).toHaveAttribute('aria-pressed', 'false');
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    expect(externalFonts).toEqual([]);
    expect(
      fontRequests.some((url) => new URL(url).origin === publicOrigin),
    ).toBe(true);
    await page.getByRole('link', { name: 'Zomak', exact: true }).click();
    await expect(page).toHaveURL(publicOrigin + '/');
    await expect(
      page.getByRole('heading', { name: 'Tu próxima mesa empieza aquí' }),
    ).toBeVisible();
  });
}
