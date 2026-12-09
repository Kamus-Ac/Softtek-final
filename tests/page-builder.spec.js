import { expect, test } from '@playwright/test';

const gestion = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const api = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const publicSite = 'http://127.0.0.1:' + (process.env.E2E_PUBLIC_PORT || 15175);
const publishedPage = api + '/public/restaurants/casa-demo/page';
const wrappedBody = /<\/?body\b|&lt;\/?body\b/i;

test('Código conserva los bloques y publica y restaura fragmentos HTML', async ({
  page,
  context,
}) => {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const canvas = page.frameLocator('#gjs iframe.gjs-frame');
  const mirror = page.locator('.CodeMirror:visible');
  const codeAlert = page
    .getByRole('region', { name: 'Modo Código' })
    .getByRole('alert');
  const selectLanguage = (name) => button(name).click();
  const readCode = () =>
    mirror.evaluate((element) => element.CodeMirror.getValue());
  async function writeCode(value) {
    await mirror.locator('.CodeMirror-code').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(value);
    await expect.poll(readCode).toBe(value);
  }
  async function publish() {
    await button('Publicar página').click();
    await expect(page.locator('#editor-status')).toContainText('Publicada:');
    const response = await page.request.get(publishedPage);
    expect(response.ok()).toBe(true);
    const result = await response.json();
    expect(result.html).not.toMatch(wrappedBody);
    return result;
  }
  async function getDraft(onAction) {
    const result = page.waitForResponse(
      (response) =>
        /\/page$/.test(response.url()) && response.request().method() === 'GET',
    );
    await onAction();
    return (await result).json();
  }

  await page.goto(gestion + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill('admin@demo.local');
  await button('Entrar').click();
  await button('Página digital').click();
  const originalHeading = await canvas.locator('h1').first().textContent();
  await page
    .getByRole('searchbox', { name: 'Buscar bloques' })
    .fill('Tres columnas');
  await page.locator('.gjs-block[title="Tres columnas"]').click();
  await expect(canvas.locator('.builder-column')).toHaveCount(3);
  await publish();
  await button('Historial').click();
  const originalVersion = await page
    .getByLabel('Versión publicada')
    .locator('option')
    .nth(1)
    .getAttribute('value');

  await button('Código').click();
  const original = await readCode();
  expect(original).toContain(originalHeading);
  expect(original).toContain('builder-columns--3');
  expect(original).not.toMatch(wrappedBody);
  await expect(
    mirror.locator('.CodeMirror-code .CodeMirror-linenumber').first(),
  ).toBeVisible();
  await expect(
    mirror.locator('.CodeMirror-code .cm-tag').first(),
  ).toBeVisible();
  const compact =
    '<section id="portada-de-prueba" class="portada"><div class="marco"><span>Primero</span><span>Segundo</span></div></section>';
  await writeCode(compact);
  await button('Formatear código').click();
  await expect.poll(readCode).toContain('\n');
  const formatted = await readCode();
  expect(formatted).not.toMatch(/^[ \t]*>/m);
  expect(
    await page.evaluate(
      ({ before, after }) => {
        const fragment = document.createElement('template');
        fragment.innerHTML = before;
        const expected = fragment.innerHTML;
        fragment.innerHTML = after;
        return fragment.innerHTML === expected;
      },
      { before: compact, after: formatted },
    ),
  ).toBe(true);
  await writeCode('<h1>Edición cancelada</h1>');
  await expect(
    page.getByRole('status').getByText('Cambios pendientes'),
  ).toBeVisible();
  await button('Cancelar').click();
  await expect(
    canvas.getByRole('heading', { name: originalHeading }),
  ).toBeVisible();
  await expect(canvas.locator('.builder-column')).toHaveCount(3);

  await button('Código').click();
  await writeCode('<h1>Posible reemplazo</h1>');
  await button('Aplicar cambios').click();
  await expect(codeAlert).toContainText(
    'Sus ajustes del editor podrían perderse',
  );
  await button('Seguir editando').click();
  for (const html of [
    '<script>/* Test */</script>',
    '<img src="/icon.svg" onload="">',
    '<a href="javascript:void(0)">Enlace</a>',
    '<iframe title="Test"></iframe>',
  ]) {
    await writeCode(html);
    await button('Vista previa del código').click();
    await expect(codeAlert).toContainText('no permitido');
    await expect(
      page.locator('iframe[title="Vista previa del código"]'),
    ).toHaveCount(0);
  }

  const html =
    original.replace(originalHeading, 'Página editada en Código') +
    '\n<section id="prueba-codigo" style="padding: 12px"><p>Contenido nuevo</p></section>';
  await writeCode(html);
  await selectLanguage('CSS');
  const css = await readCode();
  await writeCode('@import "estilos.css";');
  await button('Aplicar cambios').click();
  await expect(codeAlert).toContainText('El CSS contiene código no permitido');
  await writeCode(css + '\n#prueba-codigo { color: red');
  await button('Aplicar cambios').click();
  await expect(codeAlert).toContainText('sin cerrar');
  await writeCode(css + '\n#prueba-codigo { color: rgb(15, 70, 105); }');
  await button('Vista previa del código').click();
  const preview = page.locator('iframe[title="Vista previa del código"]');
  const previewContent = preview.contentFrame().locator('#prueba-codigo');
  await expect(preview).toHaveAttribute('sandbox', '');
  await expect(previewContent).toHaveCSS('color', 'rgb(15, 70, 105)');
  await writeCode(css + '\n#prueba-codigo { color: red');
  await expect(
    page.getByText('Se muestra la última vista previa válida.'),
  ).toBeVisible();
  await expect(previewContent).toHaveCSS('color', 'rgb(15, 70, 105)');
  await writeCode(css + '\n#prueba-codigo { color: rgb(10, 90, 120); }');
  await expect(previewContent).toHaveCSS('color', 'rgb(10, 90, 120)');
  await selectLanguage('HTML');
  await writeCode(html.replace('Contenido nuevo', 'Contenido actualizado'));
  await expect(previewContent).toHaveText('Contenido actualizado');
  await button('Cerrar vista previa').click();
  await expect(preview).toHaveCount(0);
  await selectLanguage('CSS');
  const download = page.waitForEvent('download');
  await button('Exportar CSS').click();
  expect((await download).suggestedFilename()).toBe('pagina.css');
  await button('Aplicar cambios').click();
  await expect(
    canvas.getByRole('heading', { name: 'Página editada en Código' }),
  ).toBeVisible();
  await expect(canvas.locator('#prueba-codigo')).toHaveCSS(
    'color',
    'rgb(10, 90, 120)',
  );
  await expect(canvas.locator('#prueba-codigo')).toHaveCSS('padding', '12px');
  await expect(canvas.locator('.builder-column')).toHaveCount(3);
  await expect(page.locator('#editor-status')).toHaveText(
    'Cambios sin guardar',
  );

  const save = page.waitForRequest(
    (request) => /\/page$/.test(request.url()) && request.method() === 'PUT',
  );
  await button('Guardar borrador').click();
  const payload = (await save).postDataJSON();
  expect(payload.html).not.toMatch(wrappedBody);
  expect(JSON.stringify(payload.projectData)).toContain(
    '"type":"layout-columns"',
  );
  await expect(page.locator('#toast')).toHaveText('Borrador guardado');
  await button('Volver a Gestión').click();
  await getDraft(() => button('Página digital').click());
  await expect(
    canvas.getByRole('heading', { name: 'Página editada en Código' }),
  ).toBeVisible();
  await expect(canvas.locator('.builder-column')).toHaveCount(3);
  await expect(canvas.locator('#prueba-codigo')).toHaveCSS(
    'color',
    'rgb(10, 90, 120)',
  );

  const published = await publish();
  expect(published.html).toContain('Página editada en Código');
  const visitor = await context.newPage();
  await visitor.goto(publicSite + '/casa-demo');
  const digital = visitor.frameLocator('#digital-page');
  await expect(
    digital.getByRole('heading', { name: 'Página editada en Código' }),
  ).toBeVisible();
  await expect(digital.locator('#prueba-codigo')).toHaveCSS(
    'color',
    'rgb(10, 90, 120)',
  );
  await expect(digital.locator('body')).not.toContainText(/<\/?body>/i);

  await button('Historial').click();
  await page.getByLabel('Versión publicada').selectOption(originalVersion);
  const restored = await getDraft(() =>
    button('Restaurar como borrador').click(),
  );
  expect(restored.html).not.toMatch(wrappedBody);
  expect(restored.html).toContain(originalHeading);
  await expect(
    canvas.getByRole('heading', { name: originalHeading }),
  ).toBeVisible();
  await expect(canvas.locator('.builder-column')).toHaveCount(3);
});

test('el fragmento publicado conserva los estilos de un body con atributos', async ({
  page,
}) => {
  const login = await page.request.post(api + '/api/auth/login', {
    data: { email: 'admin@demo.local', password: 'demo1234' },
  });
  expect(login.ok()).toBe(true);
  const { accessToken, user } = await login.json();
  const headers = { Authorization: 'Bearer ' + accessToken };
  const save = await page.request.put(
    api + '/api/restaurants/' + user.restaurantId + '/page',
    {
      headers,
      data: {
        projectData: {
          pages: [
            {
              component: {
                type: 'wrapper',
                attributes: { id: 'pagina-anterior' },
                classes: ['tema-anterior'],
                components: '<section><h1>Proyecto anterior</h1></section>',
              },
            },
          ],
          styles: [
            {
              selectorsAdd: 'body.tema-anterior > section',
              style: { color: 'rgb(42, 62, 82)' },
            },
            { selectorsAdd: '#pagina-anterior', style: { padding: '18px' } },
            {
              selectorsAdd: 'body > .tema-anterior > section > h1',
              style: { 'font-size': '37px' },
            },
          ],
        },
        html: '<body id="pagina-anterior" class="tema-anterior"><section><h1>Proyecto anterior</h1></section></body>',
        css: '',
      },
    },
  );
  expect(save.ok()).toBe(true);

  await page.goto(gestion + '/acceso');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Página digital' }).click();
  const canvas = page.frameLocator('#gjs iframe.gjs-frame');
  await expect(canvas.locator('#pagina-anterior')).toHaveClass(/tema-anterior/);
  await expect(canvas.locator('h1')).toHaveCSS('font-size', '37px');
  await page.getByRole('button', { name: 'Publicar página' }).click();
  await expect(page.locator('#editor-status')).toContainText('Publicada:');
  const result = await (await page.request.get(publishedPage)).json();
  expect(result.html).not.toMatch(wrappedBody);
  expect(result.html).toContain('id="pagina-anterior"');

  await page.goto(publicSite + '/casa-demo');
  const digital = page.frameLocator('#digital-page');
  await expect(
    digital.getByRole('heading', { name: 'Proyecto anterior' }),
  ).toBeVisible();
  await expect(digital.locator('section')).toHaveCSS(
    'color',
    'rgb(42, 62, 82)',
  );
  await expect(digital.locator('h1')).toHaveCSS('font-size', '37px');
  await expect(digital.locator('#pagina-anterior')).toHaveCSS(
    'padding',
    '18px',
  );
});
