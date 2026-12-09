import { expect, test } from '@playwright/test';

const gestion = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const api = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const routePath = '**/api/restaurants/*/page/ai/proposals';
const endpoint = api + '/api/restaurants/demo/page';
const menu = {
  tagName: 'section',
  type: 'restaurant-menu',
  attributes: { id: 'carta-original' },
  menuTitle: 'Carta original',
};
const reservation = {
  elementId: 'reserva-ia',
  type: 'restaurant-reservation',
  options: {
    heading: 'Reserva con Zomak',
    description: 'Elige una fecha.',
    buttonText: 'Reservar',
    alignment: 'center',
  },
};
const reserveSlot =
  '<section class="builder-restaurant-widget" id="reserva-ia"></section>';

let setupAccessToken;
async function openEditor(page) {
  page.setDefaultTimeout(8000);
  const credentials = { email: 'admin@demo.local', password: 'demo1234' };
  // The fixture API session can be shared; browser authentication stays independent.
  if (!setupAccessToken) {
    const login = await page.request.post(api + '/api/auth/login', {
      data: credentials,
    });
    expect(login.ok()).toBe(true);
    setupAccessToken = (await login.json()).accessToken;
  }
  const headers = {
    Authorization: 'Bearer ' + setupAccessToken,
  };
  const seed = await page.request.put(endpoint, {
    headers,
    data: {
      projectData: {
        pages: [
          {
            component: {
              type: 'wrapper',
              components: [
                {
                  tagName: 'section',
                  attributes: { id: 'intro' },
                  'custom-name': 'Portada editorial',
                  components:
                    '<h1 id="titulo">Portada original</h1><p>Descripción editorial</p>',
                },
                {
                  tagName: 'aside',
                  attributes: { id: 'fuera' },
                  'custom-name': 'Ficha del restaurante',
                  components: '<p id="ficha">Ficha independiente</p>',
                },
                menu,
              ],
            },
          },
        ],
        styles: [
          {
            selectors: [{ name: 'intro', type: 2 }],
            style: {
              padding: '28px',
              'background-color': 'rgb(240, 240, 240)',
            },
          },
          {
            selectorsAdd: '#fuera',
            style: { 'font-size': '26px' },
            group: 'ficha-original',
          },
        ],
      },
      html: '<h1>Portada original</h1>',
      css: '',
    },
  });
  expect(seed.ok()).toBe(true);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const frame = page.frameLocator('#gjs iframe.gjs-frame');
  await page.goto(gestion + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill(credentials.email);
  await button('Entrar').click();
  await button('Página digital').click();
  await expect(
    frame.getByRole('heading', { name: 'Portada original' }),
  ).toBeVisible();
  await button('Zomak AI').click();
  const panel = page.locator('#builder-ai');

  async function generate(instruction) {
    await panel
      .getByRole('textbox', { name: 'Instrucciones' })
      .fill(instruction);
    await button('Generar propuesta').click();
  }
  async function editTitle(value) {
    const heading = frame.locator('#titulo');
    await heading.dblclick();
    await expect(heading).toHaveAttribute('contenteditable', 'true');
    await heading.fill(value);
    await panel.getByRole('heading', { name: 'Zomak AI' }).click();
  }
  return { headers, button, frame, panel, generate, editTitle };
}

function pageProposal(html) {
  return {
    scope: 'page',
    html: html
      .replaceAll('<aside', '<section')
      .replaceAll('</aside>', '</section>')
      // Changing the tag on an existing ID is guarded by the code importer.
      .replace('id="fuera"', 'id="ficha-nueva"')
      .replace('id="ficha"', 'id="ficha-nueva-texto"')
      .replace('Portada original', 'Portada propuesta'),
    css: '#intro { padding: 32px; }',
    summary: 'Portada más legible.',
    widgets: [],
  };
}

test('instala un widget dentro de una sección que cambia de contenedor', async ({
  page,
}) => {
  const { button, frame, panel, generate } = await openEditor(page);
  await page.route(routePath, async (route) => {
    const body = route.request().postDataJSON();
    const html = body.html.replace(
      /<section id="intro"[^>]*>[\s\S]*?<\/section>/,
      (section) =>
        '<main id="portada-nueva">' +
        section.replace('</section>', reserveSlot + '</section>') +
        '</main>',
    );
    await route.fulfill({
      json: { ...pageProposal(body.html), html, widgets: [reservation] },
    });
  });

  await generate('Agrupa la portada y añade un widget de reservas');
  await button('Aplicar').click();
  await button('Confirmar aplicación').click();
  await expect(
    panel.getByText('Propuesta aplicada al borrador.'),
  ).toBeVisible();
  const widget = frame.locator('#portada-nueva #intro #reserva-ia');
  await expect(widget).toHaveAttribute(
    'data-gjs-type',
    'restaurant-reservation',
  );
  await expect(frame.locator('#portada-nueva #intro')).toBeVisible();

  await button('Deshacer').click();
  await expect(frame.locator('#portada-nueva')).toHaveCount(0);
  await expect(frame.locator('#intro')).toBeVisible();
  await button('Rehacer').click();
  await expect(widget).toHaveAttribute(
    'data-gjs-type',
    'restaurant-reservation',
  );
});

test('aplica un ID asignado por el backend y mueve el widget existente con sus opciones', async ({
  page,
}) => {
  const { button, frame, panel, generate } = await openEditor(page);
  await page.route(routePath, async (route) => {
    const { html } = route.request().postDataJSON();
    const proposal = pageProposal(html);
    const existing = proposal.html.match(
      /<section\b[^>]*\bid="carta-original"[^>]*>\s*<\/section>/,
    )?.[0];
    expect(existing).toBeDefined();
    const id = 'zomak-ai-widget-1';
    await route.fulfill({
      json: {
        ...proposal,
        html:
          proposal.html.replace(existing, '') +
          `<section id="layout-carta">${existing}<section id="${id}" class="builder-restaurant-widget"></section></section>`,
        widgets: [
          {
            ...reservation,
            elementId: id,
            options: {
              heading: 'Reservaciones',
              description: 'Elige una fecha y reserva tu mesa.',
              buttonText: 'Reservar mesa',
              alignment: 'left',
            },
          },
        ],
      },
    });
  });

  await generate('Reorganiza la carta y agrega reservas');
  await button('Aplicar').click();
  await button('Confirmar aplicación').click();
  await expect(
    panel.getByText('Propuesta aplicada al borrador.'),
  ).toBeVisible();
  const layout = frame.locator('#layout-carta');
  await expect(layout.locator('#carta-original')).toHaveAttribute(
    'data-gjs-type',
    'restaurant-menu',
  );
  await expect(
    layout.getByRole('heading', { name: 'Carta original' }),
  ).toBeVisible();
  await expect(layout.locator('#zomak-ai-widget-1')).toHaveAttribute(
    'data-gjs-type',
    'restaurant-reservation',
  );
  await button('Deshacer').click();
  await expect(frame.locator('#layout-carta')).toHaveCount(0);
  await expect(
    frame.getByRole('heading', { name: 'Carta original' }),
  ).toBeVisible();
});

test('propone una página con widgets, obtiene confirmación y permite deshacer', async ({
  page,
}) => {
  const { headers, button, frame, panel, generate, editTitle } =
    await openEditor(page);
  const calls = [];
  await page.route(routePath, async (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    const proposal = pageProposal(body.html);
    await route.fulfill({
      json: {
        ...proposal,
        html:
          proposal.html.replace('Título sin guardar', 'Portada propuesta') +
          reserveSlot,
        css:
          proposal.css +
          '#reserva-ia { background-color: rgb(224, 218, 210); }',
        widgets: [reservation],
      },
    });
  });
  await expect(panel.locator('option[value="component"]')).toBeDisabled();
  await editTitle('Título sin guardar');
  await generate('Mejora la presentación editorial');
  await expect(
    panel.getByText('Portada más legible.', { exact: true }),
  ).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    scope: 'page',
    instruction: 'Mejora la presentación editorial',
    preferences: { device: 'desktop', style: '' },
    widgets: [
      {
        elementId: 'carta-original',
        type: 'restaurant-menu',
        options: { menuTitle: 'Carta original' },
      },
    ],
  });
  expect(calls[0].html).toContain('Título sin guardar');
  expect(calls[0]).not.toHaveProperty('component');

  await button('Previsualizar').click();
  const preview = page.locator('iframe[title="Vista previa de Zomak AI"]');
  await expect(preview).toHaveAttribute('sandbox', '');
  await expect(
    preview.contentFrame().getByRole('heading', { name: 'Portada propuesta' }),
  ).toBeVisible();
  await expect(
    preview.contentFrame().getByRole('heading', { name: 'Reserva con Zomak' }),
  ).toBeVisible();
  await expect(
    preview.contentFrame().getByRole('heading', { name: 'Carta original' }),
  ).toBeVisible();
  await button('Cerrar vista previa').click();
  await expect(
    frame.getByRole('heading', { name: 'Título sin guardar' }),
  ).toBeVisible();

  await button('Aplicar').click();
  await expect(
    page.getByRole('dialog').getByText(/reemplaza o elimina/),
  ).toBeVisible();
  await expect(
    frame.getByRole('heading', { name: 'Título sin guardar' }),
  ).toBeVisible();
  await button('Confirmar aplicación').click();
  await expect(
    frame.getByRole('heading', { name: 'Portada propuesta' }),
  ).toBeVisible();
  await expect(frame.locator('#reserva-ia')).toHaveAttribute(
    'data-gjs-type',
    'restaurant-reservation',
  );
  await expect(frame.locator('#reserva-ia')).toHaveCSS(
    'background-color',
    'rgb(224, 218, 210)',
  );
  await expect(
    frame.getByRole('heading', { name: 'Carta original' }),
  ).toBeVisible();
  expect(
    (await (await page.request.get(endpoint, { headers })).json()).html,
  ).toBe('<h1>Portada original</h1>');

  await button('Deshacer').click();
  await expect(
    frame.getByRole('heading', { name: 'Título sin guardar' }),
  ).toBeVisible();
  await expect(frame.locator('#reserva-ia')).toHaveCount(0);
  await expect(frame.locator('#intro')).toHaveCSS('padding', '28px');
  await button('Rehacer').click();
  await expect(frame.locator('#reserva-ia')).toHaveAttribute(
    'data-gjs-type',
    'restaurant-reservation',
  );
  await expect(
    frame.getByRole('heading', { name: 'Portada propuesta' }),
  ).toBeVisible();

  await generate('Revisa la propuesta aplicada');
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1].html).toContain('Portada propuesta');
  expect(calls[1].widgets.map(({ elementId }) => elementId)).toEqual([
    'carta-original',
    'reserva-ia',
  ]);
  expect(Object.keys(calls[1]).sort()).toEqual([
    'css',
    'html',
    'instruction',
    'preferences',
    'scope',
    'widgets',
  ]);
  await expect(panel.getByRole('log')).toContainText(
    'Mejora la presentación editorial',
  );
});

test('combina solo la selección capturada y conserva los estilos y metadatos ajenos', async ({
  page,
}) => {
  const { headers, button, frame, panel, generate } = await openEditor(page);
  await frame.locator('#intro').click({ position: { x: 10, y: 10 } });
  await panel
    .getByRole('combobox', { name: 'Alcance', exact: true })
    .selectOption('component');
  await button('Móvil').click();
  await expect(frame.locator('#intro')).toHaveCSS('padding', '28px');
  await panel.getByLabel('Estilo (opcional)').fill('Editorial cálido');
  let request;
  await page.route(routePath, async (route) => {
    request = route.request().postDataJSON();
    await route.fulfill({
      json: {
        scope: 'component',
        html:
          '<section id="intro"><h1 id="titulo">Portada de selección</h1>' +
          reserveSlot +
          '</section>',
        css: '#intro { background-color: rgb(220, 190, 180); } @media (max-width: 375px) { #intro h1 { font-size: 19px; } }',
        summary: 'Ajuste exclusivo de la portada.',
        widgets: [reservation],
      },
    });
  });
  await generate('Mejora la portada seleccionada');
  await expect(
    panel.getByText('Ajuste exclusivo de la portada.', { exact: true }),
  ).toBeVisible();
  expect(request.scope).toBe('component');
  expect(request.component.id).toBe('intro');
  expect(request.preferences).toEqual({
    device: 'mobile',
    style: 'Editorial cálido',
  });
  await button('Aplicar').click();
  await button('Confirmar aplicación').click();
  await expect(
    frame.getByRole('heading', { name: 'Portada de selección' }),
  ).toHaveCSS('font-size', '19px');
  await expect(frame.locator('#intro')).toHaveCSS('padding', '28px');
  await expect(frame.locator('#fuera')).toHaveCSS('font-size', '26px');
  await expect(frame.locator('#fuera')).toContainText('Ficha independiente');
  await expect(
    frame.getByRole('heading', { name: 'Carta original' }),
  ).toBeVisible();
  await button('Guardar borrador').click();
  await expect(page.locator('#toast')).toHaveText('Borrador guardado');
  const saved = await (await page.request.get(endpoint, { headers })).json();
  const project = JSON.stringify(saved.projectData);
  expect(project).toContain('Portada editorial');
  expect(project).toContain('Ficha del restaurante');
  expect(project).toContain('ficha-original');
});

test('ignora respuestas tardías, detecta ediciones concurrentes y descarta sin aplicar', async ({
  page,
}) => {
  const { button, frame, panel, generate, editTitle } = await openEditor(page);
  const gates = [];
  await page.route(routePath, async (route) => {
    const body = route.request().postDataJSON();
    await new Promise((resolve) => gates.push(resolve));
    await route.fulfill({ json: pageProposal(body.html) }).catch(() => {});
  });
  await generate('Primera petición');
  await expect.poll(() => gates.length).toBe(1);
  await expect(button('Generar propuesta')).toBeDisabled();
  await button('Cancelar espera').click();
  await expect(panel.getByText(/Espera cancelada/)).toBeVisible();
  gates.shift()();
  await expect(button('Previsualizar')).toHaveCount(0);

  await generate('Mientras edito');
  await expect.poll(() => gates.length).toBe(1);
  await editTitle('Edición concurrente');
  gates.shift()();
  await expect(panel.getByRole('alert')).toContainText('El borrador cambió');
  await expect(button('Aplicar')).toHaveCount(0);
  await expect(
    frame.getByRole('heading', { name: 'Edición concurrente' }),
  ).toBeVisible();

  await generate('Propón otro diseño');
  await expect.poll(() => gates.length).toBe(1);
  gates.shift()();
  await expect(button('Aplicar')).toBeEnabled();
  await editTitle('Edición posterior');
  await expect(button('Aplicar')).toBeDisabled();
  await button('Descartar').click();
  await expect(button('Aplicar')).toHaveCount(0);
  await expect(
    frame.getByRole('heading', { name: 'Edición posterior' }),
  ).toBeVisible();
});

test('muestra errores del backend y rechaza una propuesta fuera de alcance', async ({
  page,
}) => {
  const { panel, frame, button, generate } = await openEditor(page);
  let calls = 0;
  await page.route(routePath, async (route) => {
    calls += 1;
    const body = route.request().postDataJSON();
    if (body.instruction === 'conexión') return route.abort('failed');
    if (body.instruction === 'CSS ajeno')
      return route.fulfill({
        json: {
          scope: 'component',
          html: '<section id="intro">Prueba</section>',
          css: '#intro { color:red } body { color:red }',
          summary: 'CSS global',
          widgets: [],
        },
      });
    return route.fulfill({
      status: Number(body.instruction),
      json: { error: 'Backend de prueba' },
    });
  });
  for (const [code, text] of [
    ['422', 'Revisa la instrucción'],
    ['429', 'límite de solicitudes'],
    ['502', 'incompleta o no válida'],
    ['503', 'no está disponible'],
    ['504', 'tardó demasiado'],
    ['conexión', 'No se pudo conectar'],
  ]) {
    await generate(code);
    await expect(panel.getByRole('alert')).toContainText(text);
  }
  expect(calls).toBe(6);

  await frame.locator('#intro').click({ position: { x: 10, y: 10 } });
  await panel
    .getByRole('combobox', { name: 'Alcance', exact: true })
    .selectOption('component');
  await generate('CSS ajeno');
  await expect(panel.getByRole('alert')).toContainText(
    'CSS debe quedar dentro',
  );
  await expect(button('Aplicar')).toHaveCount(0);
  await expect(
    frame.getByRole('heading', { name: 'Portada original' }),
  ).toBeVisible();
});

test('con la IA deshabilitada el editor manual conserva y guarda cambios', async ({
  page,
}) => {
  const { headers, panel, frame, button, editTitle, generate } =
    await openEditor(page);
  await editTitle('Portada editada sin Gemini');
  const rejected = page.waitForResponse((response) =>
    response.url().endsWith('/page/ai/proposals'),
  );
  await generate('Mejora el contraste');
  const response = await rejected;
  expect(response.status()).toBe(503);
  expect((await response.json()).code).toBe('ai_disabled');
  await expect(panel.getByRole('alert')).toContainText(
    'Puedes seguir editando manualmente',
  );
  await expect(
    frame.getByRole('heading', { name: 'Portada editada sin Gemini' }),
  ).toBeVisible();
  await button('Guardar borrador').click();
  await expect(page.locator('#toast')).toHaveText('Borrador guardado');
  const draft = await page.request.get(endpoint, { headers });
  expect((await draft.json()).html).toContain('Portada editada sin Gemini');
});

test('evita envíos duplicados e indica la espera tras alcanzar la cuota', async ({
  page,
}) => {
  const { panel, frame } = await openEditor(page);
  let calls = 0;
  let finish;
  const release = new Promise((resolve) => {
    finish = resolve;
  });
  await page.route(routePath, async (route) => {
    calls += 1;
    await release;
    await route.fulfill({
      status: 429,
      headers: {
        'Retry-After': '30',
        'Access-Control-Expose-Headers': 'Retry-After',
      },
      json: {
        code: 'ai_provider_quota',
        error: 'Detalle simulado del proveedor',
      },
    });
  });
  try {
    await panel
      .getByRole('textbox', { name: 'Instrucciones' })
      .fill('Mejora el contraste');
    await panel.getByRole('button', { name: 'Generar propuesta' }).dblclick();
    await expect(panel.getByRole('status')).toHaveText('Generando propuesta…');
    await expect.poll(() => calls).toBe(1);
  } finally {
    finish();
  }
  const alert = panel.getByRole('alert');
  await expect(alert).toContainText('Gemini alcanzó su cuota');
  await expect(alert).toContainText('30 s');
  await expect(alert).not.toContainText('Detalle simulado');
  await expect(
    frame.getByRole('heading', { name: 'Portada original' }),
  ).toBeVisible();
  expect(calls).toBe(1);
});
