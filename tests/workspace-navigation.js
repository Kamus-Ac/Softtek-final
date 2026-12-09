export const accountTrigger = (page) =>
  page.getByRole('button', { name: /^Menú de cuenta de / });

export const accountOptions = (page) =>
  page.getByRole('group', { name: 'Opciones de cuenta', exact: true });

export async function openAccount(page) {
  const options = accountOptions(page);
  if (!(await options.isVisible())) await accountTrigger(page).click();
  return options;
}

const accountSections = ['Configuración', 'Restaurantes', 'Equipo', 'Correos'];

export async function navigateWorkspace(page, name) {
  if (name === 'Alertas') {
    await page.getByRole('button', { name: /^Notificaciones(?:,|$)/ }).click();
    await page
      .getByRole('group', { name: 'Notificaciones', exact: true })
      .getByRole('button', { name: 'Ver todas las alertas' })
      .click();
    return;
  }
  const container = accountSections.includes(name)
    ? await openAccount(page)
    : page.getByRole('navigation', {
        name: 'Secciones de Gestión',
        exact: true,
      });
  await container.getByRole('button', { name, exact: true }).click();
}
