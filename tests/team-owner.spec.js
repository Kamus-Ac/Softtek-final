import { expect, test } from '@playwright/test';
import { navigateWorkspace, openAccount } from './workspace-navigation.js';

const GESTION = 'http://127.0.0.1:' + (process.env.E2E_GESTION_PORT || 15174);
const API = 'http://127.0.0.1:' + (process.env.E2E_API_PORT || 13150);
const fixturePassword = 'fixture-team-access';

async function login(page, email, password) {
  await page.goto(GESTION + '/acceso');
  await page.getByLabel('Correo', { exact: true }).fill(email);
  if (password)
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
}

function nav(page, name) {
  return page
    .getByRole('navigation')
    .getByRole('button', { name, exact: true });
}

async function openTeamForm(page, expectedRoles) {
  await page.getByRole('button', { name: '+ Usuario', exact: true }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByRole('option')).toHaveText(expectedRoles);
  return form;
}

async function createInTeam(form, name, email, role) {
  await form.getByLabel('Nombre', { exact: true }).fill(name);
  await form.getByLabel('Correo', { exact: true }).fill(email);
  await form.getByLabel('Contraseña', { exact: true }).fill(fixturePassword);
  await form
    .getByRole('combobox', { name: 'Rol', exact: true })
    .selectOption(role);
  await form.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(form).not.toBeVisible();
}

function teamRow(page, name) {
  return page
    .locator('article')
    .filter({ has: page.getByText(name, { exact: true }) });
}

async function apiSession(request, email, password) {
  const login = await request.post(API + '/api/auth/login', {
    data: { email, password },
  });
  expect(login.status()).toBe(200);
  return { Authorization: 'Bearer ' + (await login.json()).accessToken };
}

test('Propietario y jerarquía de Equipo en Gestión y en la API', async ({
  browser,
  page,
  request,
}) => {
  const platform = await apiSession(
    request,
    'plataforma@demo.local',
    'demo1234',
  );
  const restaurant = await request.post(API + '/api/restaurants', {
    headers: platform,
    data: { name: 'Equipo E2E', slug: 'equipo-e2e', city: 'Puebla' },
  });
  expect(restaurant.status()).toBe(201);
  const rid = (await restaurant.json()).id;
  const team = API + '/api/restaurants/' + rid + '/users';
  const ownerEmail = 'owner-e2e@example.test';
  const managerEmail = 'gerente-e2e@example.test';

  await login(page, 'plataforma@demo.local');
  await teamRow(page, 'Equipo E2E')
    .getByRole('button', { name: 'Administrar' })
    .click();
  await navigateWorkspace(page, 'Equipo');
  const allRoles = ['Mesero', 'Cocina', 'Gerente', 'Propietario'];
  await createInTeam(
    await openTeamForm(page, allRoles),
    'Responsable E2E',
    ownerEmail,
    'owner',
  );
  const ownerRow = teamRow(page, 'Responsable E2E');
  await expect(ownerRow).toContainText('Propietario');
  await expect(
    ownerRow.getByRole('button', { name: 'Desactivar' }),
  ).toHaveCount(0);
  const globalForm = await openTeamForm(page, allRoles.slice(0, 3));
  await expect(
    globalForm.getByText('Este restaurante ya tiene un propietario activo.'),
  ).toBeVisible();
  await globalForm.getByRole('button', { name: 'Cancelar' }).click();

  const ownerContext = await browser.newContext();
  const managerContext = await browser.newContext();
  try {
    const ownerPage = await ownerContext.newPage();
    await login(ownerPage, ownerEmail, fixturePassword);
    for (const tab of [
      'Resumen',
      'Página digital',
      'Visión y zonas',
      'Reportes',
    ]) {
      await expect(nav(ownerPage, tab)).toBeVisible();
    }
    await expect(
      (await openAccount(ownerPage)).getByRole('button', {
        name: 'Restaurantes',
      }),
    ).toHaveCount(0);
    await navigateWorkspace(ownerPage, 'Equipo');
    await createInTeam(
      await openTeamForm(ownerPage, allRoles.slice(0, 3)),
      'Gerente E2E',
      managerEmail,
      'gerente',
    );
    await expect(
      teamRow(ownerPage, 'Gerente E2E').getByRole('button', {
        name: 'Desactivar',
      }),
    ).toBeVisible();
    await expect(
      teamRow(ownerPage, 'Responsable E2E').getByRole('button', {
        name: 'Desactivar',
      }),
    ).toHaveCount(0);

    const managerPage = await managerContext.newPage();
    await login(managerPage, managerEmail, fixturePassword);
    await navigateWorkspace(managerPage, 'Equipo');
    await createInTeam(
      await openTeamForm(managerPage, allRoles.slice(0, 2)),
      'Mesero E2E',
      'mesero-e2e@example.test',
      'mesero',
    );
    await expect(
      teamRow(managerPage, 'Mesero E2E').getByRole('button', {
        name: 'Desactivar',
      }),
    ).toBeVisible();
    await expect(
      teamRow(managerPage, 'Responsable E2E').getByRole('button', {
        name: 'Desactivar',
      }),
    ).toHaveCount(0);
    await expect(
      teamRow(managerPage, 'Gerente E2E').getByRole('button', {
        name: 'Desactivar',
      }),
    ).toHaveCount(0);

    const owner = await apiSession(request, ownerEmail, fixturePassword);
    const manager = await apiSession(request, managerEmail, fixturePassword);
    const list = await request.get(API + '/api/restaurants', {
      headers: owner,
    });
    expect((await list.json()).map(({ id }) => id)).toEqual([rid]);
    const foreign = await request.get(API + '/api/restaurants/demo/users', {
      headers: owner,
    });
    expect(foreign.status()).toBe(403);
    const people = await request.get(team, { headers: platform });
    const { id: ownerId } = (await people.json()).find(
      ({ role }) => role === 'owner',
    );
    for (const headers of [platform, manager]) {
      expect(
        (await request.delete(team + '/' + ownerId, { headers })).status(),
      ).toBe(403);
    }
    const forbidden = {
      name: 'Rechazado',
      email: 'rechazado-e2e@example.test',
      password: fixturePassword,
    };
    const attempt = await request.post(team, {
      headers: manager,
      data: { ...forbidden, role: 'gerente' },
    });
    expect(attempt.status()).toBe(403);
    const conflict = await request.post(team, {
      headers: platform,
      data: { ...forbidden, role: 'owner' },
    });
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).error).toContain(
      'ya tiene un propietario activo',
    );
  } finally {
    await ownerContext.close();
    await managerContext.close();
  }
});
