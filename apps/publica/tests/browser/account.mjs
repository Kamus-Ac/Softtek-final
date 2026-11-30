import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../helpers/page-renderer-loader.mjs";

const linkModule = import.meta.resolve("next/link.js");
const bridge = "data:text/javascript," + encodeURIComponent(
  `import module from ${JSON.stringify(linkModule)}; export default module.default ?? module;`);
registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === "next/link" ? { url: bridge, shortCircuit: true } : nextResolve(specifier, context);
  },
});
const { MyReservationsScreen } = await import("../../src/features/account/components/MyReservationsScreen.tsx");
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const demo = process.argv.includes("--demo");
const browser = await chromium.launch({ channel: "chrome" });
const widths = [320, 375, 768, 1440];
const name = "Cliente de demostración";
const email = "cliente-demo@example.test";
const authCookie = "publica-demo-auth";
const errors = [];
const heading = (page, text) => page.getByRole("heading", { name: text, exact: true });
const link = (page, text) => page.getByRole("link", { name: text, exact: true });
const button = (page, text) => page.getByRole("button", { name: text, exact: true });
const field = (page, text) => page.getByLabel(text, { exact: true });

async function isolated(run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|server.render|did not match/i.test(message.text())) errors.push(message.text());
  });
  page.on("request", (request) => {
    for (const value of new URL(request.url()).searchParams.values()) {
      if (value.includes(email) || value.includes(name) || value.includes("Cliente temporal")) errors.push("Datos privados en la URL.");
    }
  });
  try { await run(page, context); } finally { await context.close(); }
}

async function blocked(page, path) {
  await page.goto(origin + path);
  await page.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("returnTo") === path.split("?")[0]);
  assert.doesNotMatch(await page.locator("main").innerText(), /cliente-demo@example\.test|DEMO-HISTORIAL/);
}

async function login(page) {
  await field(page, "Correo electrónico").fill(email);
  await field(page, "Contraseña").fill("Clave-ficticia-Local27!");
  await button(page, "Iniciar sesión").click();
}

function contrast(element) {
  const style = getComputedStyle(element);
  const canvas = document.createElement("canvas").getContext("2d");
  function luminance(color) {
    canvas.fillStyle = "#fff";
    canvas.fillRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const levels = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
  return (levels[0] + 0.05) / (levels[1] + 0.05);
}

async function openBookingContact(page) {
  assert.equal((await page.goto(origin + "/restaurantes/casa-oliva/reservar")).status(), 200);
  const dayField = field(page, "Fecha");
  const next = new Date(await dayField.inputValue() + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + ((4 - next.getUTCDay() + 6) % 7) + 1);
  await dayField.fill(next.toISOString().slice(0, 10));
  await button(page, "Consultar disponibilidad").click();
  await page.getByRole("radio", { name: "13:00", exact: true }).check();
  await button(page, "Continuar con el contacto").click();
  await heading(page, "Datos de contacto").waitFor();
}

try {
  await isolated(async (page, context) => {
    await blocked(page, "/perfil");
    await blocked(page, "/mis-reservas");
    if (!demo) {
      await login(page);
      await page.getByRole("alert").filter({ hasText: "todavía no está configurada" }).waitFor();
      assert.equal((await context.cookies()).some(({ name }) => name === authCookie), false);
      await openBookingContact(page);
      assert.equal(await field(page, "Nombre completo").inputValue(), "");
      assert.equal(await field(page, "Correo electrónico").inputValue(), "");
    }
  });

  if (demo) {
    await isolated(async (page, context) => {
      const assets = new Set();
      page.on("response", (response) => {
        if (response.ok() && ["script", "stylesheet"].includes(response.request().resourceType())) assets.add(response.url());
      });
      await blocked(page, "/perfil");
      await login(page);
      await heading(page, "Perfil").waitFor();
      await page.getByText(email, { exact: true }).waitFor();
      const accountNav = page.getByRole("navigation", { name: "Navegación de cuenta" });
      assert.equal(await accountNav.getByRole("link", { name: "Perfil" }).getAttribute("aria-current"), "page");
      assert.equal(await page.getByText("Teléfono", { exact: true }).count(), 0);
      const auth = (await context.cookies()).find(({ name: key }) => key === authCookie);
      await button(page, "Editar perfil").focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      const fullName = field(page, "Nombre completo");
      const phone = field(page, "Teléfono (opcional)");
      assert.equal(await fullName.evaluate((node) => node.matches(":focus-visible")), true);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 950 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        assert.ok((await fullName.boundingBox()).height >= 44);
      }
      assert.ok(await button(page, "Solicitar actualización").evaluate(contrast) >= 4.5);
      await fullName.fill(" ");
      await phone.fill("123");
      await button(page, "Solicitar actualización").click();
      await page.getByRole("alert").filter({ hasText: "Revisa los campos indicados" }).waitFor();
      assert.equal(await fullName.getAttribute("aria-invalid"), "true");
      assert.ok(await phone.getAttribute("aria-describedby"));
      await button(page, "Cancelar edición").click();
      await button(page, "Editar perfil").evaluate((element) => element.focus());
      await page.keyboard.press("Enter");
      assert.equal(await fullName.inputValue(), name);
      assert.equal(await phone.inputValue(), "");
      await fullName.fill("Cliente temporal");
      await phone.fill("+52 555 010 1000");
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      const profileUrl = (url) => url.pathname === "/perfil";
      await page.route(profileUrl, async (route) => {
        if (route.request().method() === "POST") await held;
        await route.continue();
      });
      try {
        await button(page, "Solicitar actualización").click();
        await page.getByRole("status").filter({ hasText: "Validando los datos" }).waitFor();
        assert.equal(await button(page, "Solicitar actualización").isDisabled(), true);
      } finally {
        release();
      }
      await page.getByRole("alert").filter({ hasText: "La actualización todavía no está disponible" }).waitFor();
      await page.unroute(profileUrl);
      await page.reload();
      await page.getByText(name, { exact: true }).waitFor();
      assert.equal(await page.getByText("Cliente temporal", { exact: true }).count(), 0);

      await accountNav.getByRole("link", { name: "Mis reservas" }).click();
      await heading(page, "Próximas").waitFor();
      assert.equal(await accountNav.getByRole("link", { name: "Mis reservas" }).getAttribute("aria-current"), "page");
      const cards = page.getByRole("article");
      assert.deepEqual(await cards.getByRole("heading").allTextContents(), ["Casa Oliva", "Raíz Norte"]);
      assert.ok(await page.getByText("Confirmada", { exact: true }).evaluate(contrast) >= 4.5);
      assert.ok(await page.getByText("Pendiente", { exact: true }).evaluate(contrast) >= 4.5);
      assert.equal(await cards.first().locator('time[datetime="2036-06-12T19:00:00Z"]').innerText(), "13:00");
      await link(page, "Historial").click();
      await heading(page, "Historial").waitFor();
      assert.equal(await link(page, "Historial").getAttribute("aria-current"), "page");
      assert.deepEqual(await cards.getByRole("heading").allTextContents(), ["Casa Oliva", "Kumo"]);
      assert.ok(await page.getByText("Cancelada", { exact: true }).evaluate(contrast) >= 4.5);
      await page.reload();
      await heading(page, "Historial").waitFor();
      assert.equal(new URL(page.url()).searchParams.get("tab"), "historial");
      await link(page, "Todas").click();
      await heading(page, "Todas").waitFor();
      assert.equal(await cards.count(), 4);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 950 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        assert.ok((await link(page, "Todas").boundingBox()).height >= 44);
      }
      await page.goto(origin + "/mis-reservas?tab=historial&tab=todas&customerId=otra-identidad");
      await heading(page, "Próximas").waitFor();
      assert.equal(await cards.count(), 2);
      await page.waitForLoadState("networkidle");
      assert.ok(assets.size > 0);
      for (const url of assets) {
        const asset = await context.request.get(url);
        assert.ok(asset.ok());
        assert.doesNotMatch(await asset.text(), /gjs-editor-cont|\.gjs-pn-btn|node_modules[\\/]grapesjs[\\/]/);
        await asset.dispose();
      }
      await link(page, "Ver ficha de Casa Oliva").click();
      await page.waitForURL(origin + "/restaurantes/casa-oliva");
      await openBookingContact(page);
      assert.equal(await fullName.inputValue(), name);
      assert.equal(await field(page, "Correo electrónico").inputValue(), email);
      const consent = page.getByRole("checkbox", { name: /Acepto que se usen/ });
      assert.equal(await consent.isChecked(), false);
      await fullName.fill("Cliente temporal");
      await consent.check();
      await button(page, "Revisar solicitud").click();
      await button(page, "Solicitar reserva de demostración").click();
      await heading(page, "Reserva simulada confirmada").waitFor();
      const guestReference = await page.getByLabel("Referencia de demostración").innerText();
      await page.goto(origin + "/mis-reservas?tab=todas");
      await heading(page, "Todas").waitFor();
      assert.equal(await cards.count(), 4);
      assert.equal(await page.getByText(guestReference, { exact: true }).count(), 0);
      await accountNav.getByRole("link", { name: "Perfil" }).click();
      await page.getByText(name, { exact: true }).waitFor();
      await button(page, "Cerrar sesión").click();
      await page.waitForURL(origin + "/");
      assert.equal((await context.cookies()).some(({ name: key }) => key === authCookie), false);
      await page.goBack();
      await page.waitForURL((url) => url.pathname === "/login");
      assert.equal(await cards.count(), 0);
      await blocked(page, "/perfil");
      await context.addCookies([{ ...auth, value: auth.value.slice(0, -1) + (auth.value.endsWith("A") ? "B" : "A") }]);
      await blocked(page, "/mis-reservas");
      await page.goto(origin + "/reservas/confirmacion");
      assert.equal(await page.getByLabel("Referencia de demostración").innerText(), guestReference);
      await openBookingContact(page);
      assert.equal(await fullName.inputValue(), "");
      assert.equal(await field(page, "Correo electrónico").inputValue(), "");
      assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    });

    await isolated(async (page, context) => {
      await blocked(page, "/perfil");
      await login(page);
      await button(page, "Editar perfil").click();
      await field(page, "Nombre completo").fill("Cliente temporal");
      await context.clearCookies({ name: authCookie });
      await button(page, "Solicitar actualización").click();
      await page.getByRole("alert").filter({ hasText: "Inicia sesión para modificar el perfil" }).waitFor();
      await blocked(page, "/perfil");
    });
  }

  await isolated(async (page) => {
    for (const [total, emptyText] of [[0, "Todavía no tienes reservaciones."], [2, "No tienes próximas reservaciones."]]) {
      const screen = createElement(MyReservationsScreen, { tab: "proximas", result: { status: "ready", entries: [], total } });
      await page.setContent(renderToStaticMarkup(screen));
      await page.getByText(emptyText, { exact: true }).waitFor();
      assert.equal(await link(page, "Buscar restaurantes").getAttribute("href"), "/restaurantes");
    }
    const unavailable = createElement(MyReservationsScreen, { tab: "historial", result: { status: "ready", total: 1, entries: [{
      id: "archived-fixture", restaurantName: "Restaurante ficticio retirado", startsAt: "2025-06-13T23:30:00Z",
      status: "pending", partySize: 2,
    }] } });
    await page.setContent(renderToStaticMarkup(unavailable));
    await page.getByText("Ficha pública no disponible.", { exact: true }).waitFor();
    await page.getByText("Zona horaria no disponible.", { exact: true }).waitFor();
    assert.equal(await page.getByText("Referencia no disponible", { exact: true }).count(), 1);
    assert.equal(await page.getByRole("article").getByRole("link").count(), 0);
  });
  assert.deepEqual(errors, []);
  console.log(`Chrome ${browser.version()} en ${origin}, modo ${demo ? "demostrativo" : "deshabilitado"}. Cuenta, autorización, estados vacíos, privacidad y reserva de invitado comprobados.`);
} finally {
  await browser.close();
}
