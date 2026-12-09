import { readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { test, expect } from '@playwright/test';

const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const live = (rid) => API + '/api/restaurants/' + rid + '/vision/live';
const auth = (token) => ({ Authorization: 'Bearer ' + token });
const sourceJpeg = (index) =>
  readFile(
    new URL(
      '../simulacion.1/simulacion/' + String(index).padStart(5, '0') + '.jpg',
      import.meta.url,
    ),
    'base64',
  );

async function session(request, email) {
  const response = await request.post(API + '/api/auth/login', {
    data: { email, password: 'demo1234' },
  });
  expect(response.ok()).toBeTruthy();
  return auth((await response.json()).accessToken);
}

async function openVision(page) {
  await page
    .getByRole('button', { name: 'Visión y zonas', exact: true })
    .click();
  await page.getByRole('button', { name: 'Abrir visor en vivo' }).click();
}

async function login(page, email) {
  await page.goto(GESTION + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
}

test('Visión en vivo aísla cámaras, recupera la señal y limpia el visor al cambiar de local', async ({
  page,
  browser,
  request,
}) => {
  const platform = await session(request, 'plataforma@demo.local');
  const manager = await session(request, 'admin@demo.local');
  const restaurant = await request.post(API + '/api/restaurants', {
    headers: platform,
    data: {
      slug: 'vision-prueba-e2e',
      name: 'Visión prueba E2E',
      city: 'Monterrey',
    },
  });
  expect(restaurant.ok()).toBeTruthy();
  const other = (await restaurant.json()).id;

  async function register(rid, headers) {
    const response = await request.post(
      API + '/api/restaurants/' + rid + '/vision/devices',
      {
        headers,
        data: { name: 'Cámara E2E' },
      },
    );
    expect(response.status()).toBe(201);
    return auth((await response.json()).token);
  }

  const demoDevice = await register('demo', manager);
  const otherDevice = await register(other, platform);
  const frames = await Promise.all([0, 1, 2, 3].map(sourceJpeg));
  async function publish(rid, headers, jpeg, frameSeq, analysis = {}) {
    const response = await request.post(live(rid), {
      headers,
      data: {
        source: 'sample',
        capturedAt: new Date().toISOString(),
        jpeg,
        frameSeq,
        ...analysis,
      },
    });
    expect(response.status()).toBe(200);
  }

  await login(page, 'admin@demo.local');
  await openVision(page);
  await expect(page.getByText('Sin señal', { exact: true })).toBeVisible();
  await publish(other, otherDevice, frames[1], 0);
  expect((await request.get(live(other), { headers: manager })).status()).toBe(
    403,
  );
  await expect(page.getByAltText('Cuadro en vivo original')).toHaveCount(0);

  const captureAt = performance.now();
  await publish('demo', demoDevice, frames[0], 0);
  const original = page.getByAltText('Cuadro en vivo original');
  await expect(original).toHaveJSProperty('complete', true);
  await expect
    .poll(() => original.evaluate((image) => image.naturalWidth))
    .toBeGreaterThan(0);
  const firstPaintMs = performance.now() - captureAt;
  let previous = captureAt;
  for (let index = 1; index < frames.length; index++) {
    const remaining = previous + 250 - performance.now();
    if (remaining > 0) await pause(remaining);
    previous = performance.now();
    await publish('demo', demoDevice, frames[index], index);
  }
  const observedFps =
    ((frames.length - 1) * 1000) / (performance.now() - captureAt);
  console.log(
    `JPEG piloto: ${observedFps.toFixed(2)} FPS; POST a imagen visible: ${firstPaintMs.toFixed(0)} ms`,
  );
  await expect(
    page.getByText('Fuente de prueba', { exact: false }),
  ).toBeVisible();
  await expect(page.getByText('Sin señal', { exact: true })).toBeVisible();
  await expect(original).toHaveCount(0);

  await publish('demo', demoDevice, frames[0], 0, {
    analysisStatus: 'degraded',
  });
  await expect(
    page.getByText('Análisis degradado', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Máscaras', exact: true }).click();
  await expect(
    page.getByText('Mostrando la imagen original', { exact: false }),
  ).toBeVisible();
  await pause(220);
  await publish('demo', demoDevice, frames[0], 1, {
    analysisStatus: 'ready',
    annotatedJpeg: frames[0],
  });
  await expect(page.getByAltText('Cuadro en vivo con máscaras')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar visor' }).click();
  await expect(page.getByAltText('Cuadro en vivo con máscaras')).toHaveCount(0);

  const platformContext = await browser.newContext();
  try {
    const platformPage = await platformContext.newPage();
    await login(platformPage, 'plataforma@demo.local');
    const selector = platformPage.locator('aside').getByRole('combobox');
    await selector.selectOption('demo');
    await openVision(platformPage);
    await pause(220);
    await publish('demo', demoDevice, frames[0], 2);
    await expect(
      platformPage.getByAltText('Cuadro en vivo original'),
    ).toBeVisible();
    await selector.selectOption(other);
    await expect(
      platformPage.getByAltText('Cuadro en vivo original'),
    ).toHaveCount(0);
    await openVision(platformPage);
    await expect(
      platformPage.getByText('Sin señal', { exact: true }),
    ).toBeVisible();
    await publish(other, otherDevice, frames[1], 1);
    await expect(
      platformPage.getByAltText('Cuadro en vivo original'),
    ).toHaveAttribute('src', 'data:image/jpeg;base64,' + frames[1]);
  } finally {
    await platformContext.close();
  }
});
