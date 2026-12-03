import { test, expect } from '@playwright/test';

const GESTION = 'http://127.0.0.1:15184';
const PUBLIC = 'http://127.0.0.1:15185';
const nav = (page, label) =>
  page
    .getByRole('navigation')
    .getByRole('button', { name: label, exact: true })
    .click();
async function login(page, email = 'admin@simulation.test') {
  await page.goto(GESTION);
  await expect(page.getByLabel('Entorno de simulación')).toBeVisible();
  await page.getByLabel('Correo', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
}

test('recorre datos precargados, pedido-cocina-cobro y reserva pública', async ({
  page,
  context,
}, testInfo) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await expect(
    page.getByRole('heading', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await page.getByText('Recorrido de simulación', { exact: true }).click();
  await expect(page.getByLabel('Entorno de simulación')).toContainText(
    'No implementado',
  );
  await page.getByRole('button', { name: 'Abrir Mesas', exact: true }).click();
  await expect(page.locator('.tables .table')).toHaveCount(10);
  await page.locator('[data-action="table-detail"][data-id="sim-t1"]').click();
  await page.getByRole('button', { name: 'Tomar pedido', exact: true }).click();
  await page.getByLabel(/Tacos de setas/).fill('1');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Guardar', exact: true })
    .click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await nav(page, 'Cocina');
  const order = page.locator('.order-card').filter({ hasText: 'Mesa 1' });
  await order.getByRole('button', { name: 'Preparar', exact: true }).click();
  await order
    .getByRole('button', { name: 'Listo para entregar', exact: true })
    .click();
  await order
    .getByRole('button', { name: 'Marcar entregado', exact: true })
    .click();
  await nav(page, 'Mesas');
  await page.locator('[data-action="table-detail"][data-id="sim-t1"]').click();
  await page
    .getByRole('button', { name: 'Solicitar cuenta', exact: true })
    .click();
  await page.locator('[data-action="table-detail"][data-id="sim-t1"]').click();
  await page
    .getByRole('button', { name: 'Registrar cobro y liberar', exact: true })
    .click();
  await expect(
    page.locator('[data-action="table-detail"][data-id="sim-t1"]'),
  ).toContainText('Libre');
  const visitor = await context.newPage();
  await visitor.goto(PUBLIC + '/la-terraza-simulacion');
  await expect(
    visitor.getByRole('heading', {
      name: 'La Terraza · Simulación',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    visitor
      .frameLocator('#digital-page')
      .getByRole('heading', { name: 'La Terraza', exact: true }),
  ).toBeVisible();
  await expect(visitor.locator('.menu-item')).toHaveCount(6);
  await visitor
    .getByLabel('Fecha', { exact: true })
    .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  await visitor
    .getByRole('button', { name: 'Consultar disponibilidad' })
    .click();
  await visitor.getByLabel('Tu nombre').fill('Recorrido de prueba');
  await visitor
    .getByLabel('Correo de confirmación')
    .fill('recorrido@simulation.test');
  await visitor.getByRole('checkbox').check();
  await visitor.getByRole('button', { name: 'Confirmar reserva' }).click();
  await expect(
    visitor.getByRole('heading', { name: 'Reserva confirmada', exact: true }),
  ).toBeVisible();
  await nav(page, 'Reservas');
  await expect(page.locator('#reservation-list')).toContainText(
    'Recorrido de prueba',
  );
  await nav(page, 'Correos demo');
  await expect(page.locator('#view')).toContainText(
    'recorrido@simulation.test',
  );
  await visitor.getByRole('button', { name: 'Cancelar mi reserva' }).click();
  for (const label of [
    'Menú',
    'Equipo',
    'Configuración',
    'Reportes',
    'Alertas',
    'Visión y zonas',
  ]) {
    await nav(page, label);
    await expect(page.locator('#view')).not.toBeEmpty();
  }
  await expect(page.locator('#frame-image')).toBeVisible();
  await nav(page, 'Página digital');
  await expect(page.locator('#gjs iframe.gjs-frame')).toBeVisible();
  await page
    .getByRole('button', { name: 'Guardar borrador', exact: true })
    .click();
  await expect(page.locator('#toast')).toHaveText('Borrador guardado');
  await page.screenshot({
    path: testInfo.outputPath('editor-simulacion.png'),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test('plano precargado y guía se adaptan a móvil, tablet y escritorio', async ({
  page,
}, testInfo) => {
  await login(page);
  await nav(page, 'Mesas');
  await page
    .getByRole('button', { name: 'Mostrar plano 2D', exact: true })
    .click();
  await page.getByRole('button', { name: 'Vista 3D', exact: true }).click();
  await expect(
    page.getByRole('img', { name: 'Plano 3D de Salón principal', exact: true }),
  ).toHaveAttribute('data-ready', 'true');
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('simulacion-' + width + '.png'),
      fullPage: true,
    });
  }
});

test('cuentas precargadas conservan permisos y reservas de cliente', async ({
  browser,
}) => {
  for (const [email, section] of [
    ['mesero@simulation.test', 'Mesas'],
    ['cocina@simulation.test', 'Cocina'],
    ['plataforma@simulation.test', 'Restaurantes'],
  ]) {
    const page = await browser.newPage();
    await login(page, email);
    await expect(
      page.getByRole('heading', { name: section, exact: true }),
    ).toBeVisible();
    if (email !== 'plataforma@simulation.test')
      await expect(
        page
          .getByRole('navigation')
          .getByRole('button', { name: 'Configuración', exact: true }),
      ).toHaveCount(0);
    await page.close();
  }
  const customer = await browser.newPage();
  await customer.goto(PUBLIC + '/cuenta');
  const signIn = customer.locator('form').filter({
    has: customer.getByRole('button', { name: 'Entrar', exact: true }),
  });
  await signIn
    .getByLabel('Correo', { exact: true })
    .fill('cliente@simulation.test');
  await signIn.getByLabel('Contraseña', { exact: true }).fill('simula1234');
  await signIn.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(
    customer.getByRole('heading', { name: 'Mis reservas', exact: true }),
  ).toBeVisible();
  await expect(customer.locator('.reservation-row')).toHaveCount(1);
  await customer.close();
});

test('muestra visual de Resumen conserva datos, accesos y alcance de estilos', async ({
  page,
}, testInfo) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await expect(
    page.getByTestId('metric-occupancy').locator('.metric-value'),
  ).not.toHaveText('—');
  await expect(page.locator('.dashboard-shell')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Cada mesa cuenta', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Servicio en marcha', exact: true }),
  ).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath('resumen-muestra-' + width + '.png'),
      fullPage: true,
    });
    await page.screenshot({
      path: testInfo.outputPath('resumen-portada-' + width + '.png'),
    });
  }
  await page.getByRole('button', { name: 'Nuevo pedido', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancelar', exact: true })
    .click();
  await page.getByTestId('metric-occupancy').getByRole('button').click();
  await expect(page.locator('.dashboard-shell')).toHaveCount(0);
  await nav(page, 'Resumen');
  await expect(page.locator('.dashboard-shell')).toHaveCount(1);
  expect(errors).toEqual([]);
});
