import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const demo = process.argv.includes("--demo");
const browser = await chromium.launch({ channel: "chrome" });
const demoEmail = "cliente-demo@example.test";
const password = "Clave-ficticia-Local27!";
const digest = createHash("sha256").update(password, "utf16le").digest("hex");
const sessionName = "publica-demo-auth";
const receiptName = "publica-demo-reservation";
const widths = [320, 375, 768, 1440];
const errors = [];
const sensitiveIn = (value) => value.includes(password) || value.includes(digest);

const heading = (page, name) => page.getByRole("heading", { name, exact: true });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const mail = (page) => page.getByLabel("Correo electrónico", { exact: true });
const secret = (page) => page.getByLabel("Contraseña", { exact: true });
const repeat = (page) => page.getByLabel("Confirmación de contraseña", { exact: true });
const signIn = (page) => button(page, "Iniciar sesión");

async function isolated(run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (sensitiveIn(message.text()) || (message.type() === "error" && /hydrat|server.render|did not match/i.test(message.text()))) {
      errors.push("Mensaje de navegador inesperado durante la autenticación.");
    }
  });
  page.on("request", (request) => {
    if (sensitiveIn(decodeURIComponent(request.url()))) errors.push("Credenciales en una URL.");
  });
  try { await run(page, context); } finally { await context.close(); }
}

function contrast(element) {
  const colors = getComputedStyle(element);
  const context = document.createElement("canvas").getContext("2d");
  const luminance = (color) => {
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
      const s = value / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const levels = [luminance(colors.color), luminance(colors.backgroundColor)].sort((a, b) => b - a);
  return (levels[0] + 0.05) / (levels[1] + 0.05);
}

async function login(page, expected, pass = password) {
  await mail(page).fill(demoEmail);
  await secret(page).fill(pass);
  await signIn(page).click();
  if (expected.startsWith("/")) await page.waitForURL(origin + expected);
  else await page.getByRole("alert").filter({ hasText: expected }).waitFor();
}

async function assertResponsive(page) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 950 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.ok((await secret(page).boundingBox()).height >= 44);
  }
}

async function assertBlocked(page, path) {
  const response = await page.goto(origin + path);
  assert.equal(response.status(), 200);
  await page.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("returnTo") === path);
  assert.doesNotMatch(await page.locator("main").innerText(), /cliente-demo@example\.test/);
}

async function makeGuestReceipt(page) {
  await page.goto(origin + "/restaurantes/casa-oliva/reservar");
  const date = page.getByLabel("Fecha", { exact: true });
  const next = new Date(await date.inputValue() + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + ((4 - next.getUTCDay() + 6) % 7) + 1);
  await date.fill(next.toISOString().slice(0, 10));
  await button(page, "Consultar disponibilidad").click();
  await page.getByRole("radio", { name: "13:00", exact: true }).check();
  await button(page, "Continuar con el contacto").click();
  await page.getByLabel("Nombre completo").fill("Invitado ficticio");
  await mail(page).fill("invitado@example.test");
  await page.getByRole("checkbox", { name: /Acepto que se usen/ }).check();
  await button(page, "Revisar solicitud").click();
  await button(page, "Solicitar reserva de demostración").click();
  await page.waitForURL(origin + "/reservas/confirmacion");
  await heading(page, "Reserva simulada confirmada").waitFor();
  return page.getByLabel("Referencia de demostración").innerText();
}

try {
  await isolated(async (page, context) => {
    const assets = new Set();
    page.on("response", (response) => {
      if (response.ok() && ["script", "stylesheet"].includes(response.request().resourceType())) assets.add(response.url());
    });
    assert.equal((await page.goto(origin + "/login")).status(), 200);
    await heading(page, "Iniciar sesión").waitFor();
    assert.equal(await mail(page).getAttribute("autocomplete"), "username");
    assert.equal(await secret(page).getAttribute("autocomplete"), "current-password");
    await assertResponsive(page);
    assert.ok(await signIn(page).evaluate(contrast) >= 4.5);
    await mail(page).focus();
    await page.keyboard.press("Tab");
    assert.equal(await secret(page).evaluate((input) => input.matches(":focus-visible")), true);
    await page.keyboard.press("Enter");
    await page.getByRole("alert").filter({ hasText: "Revisa los campos" }).waitFor();
    assert.ok(await mail(page).getAttribute("aria-describedby"));
    assert.equal(await secret(page).getAttribute("aria-invalid"), "true");

    await link(page, "Crear una cuenta").click();
    await heading(page, "Registro").waitFor();
    assert.equal(await page.getByLabel("Nombre completo").getAttribute("autocomplete"), "name");
    assert.equal(await mail(page).getAttribute("autocomplete"), "email");
    assert.equal(await secret(page).getAttribute("autocomplete"), "new-password");
    assert.equal(await repeat(page).getAttribute("autocomplete"), "new-password");
    await assertResponsive(page);
    await page.getByLabel("Nombre completo").fill("Cuenta ficticia");
    await mail(page).fill("registro@example.test");
    await secret(page).fill(password);
    await repeat(page).fill("otra-clave-ficticia");
    await button(page, "Solicitar registro").click();
    await page.getByText("Repite la misma contraseña.").waitFor();
    assert.equal(await repeat(page).getAttribute("aria-invalid"), "true");
    await secret(page).fill(password);
    await repeat(page).fill(password);
    await button(page, "Solicitar registro").click();
    const noRegistry = demo ? "El registro de cuentas todavía no está disponible." : "La autenticación de clientes todavía no está configurada.";
    await page.getByRole("alert").filter({ hasText: noRegistry }).waitFor();
    assert.equal(await secret(page).inputValue(), "");
    assert.equal(await repeat(page).inputValue(), "");
    assert.equal((await context.cookies()).some(({ name }) => name === sessionName), false);
    await link(page, "Ir a iniciar sesión").click();
    await heading(page, "Iniciar sesión").waitFor();
    await page.waitForLoadState("networkidle");
    assert.ok(assets.size > 0);
    for (const url of assets) {
      const asset = await context.request.get(url);
      assert.ok(asset.ok());
      const source = await asset.text();
      assert.doesNotMatch(source, /gjs-editor-cont|\.gjs-pn-btn|node_modules[\\/]grapesjs[\\/]|demo-auth-secret|PUBLICA_DEMO_AUTH_PASSWORD_SHA256/);
      assert.equal(sensitiveIn(source), false);
      await asset.dispose();
    }
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    await assertBlocked(page, "/perfil");
    await assertBlocked(page, "/mis-reservas");
  });

  if (demo) {
    await isolated(async (page, context) => {
      await assertBlocked(page, "/mis-reservas");
      await login(page, "El correo o la contraseña no son válidos.", "ficticia-incorrecta");
      assert.equal((await context.cookies()).some(({ name }) => name === sessionName), false);
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      const loginRoute = (url) => url.pathname === "/login";
      await page.route(loginRoute, async (route) => {
        if (route.request().method() === "POST") await held;
        await route.continue();
      });
      try {
        await mail(page).fill(demoEmail);
        await secret(page).fill(password);
        await signIn(page).click();
        await page.getByRole("status").filter({ hasText: "Procesando" }).waitFor();
        assert.equal(await signIn(page).isDisabled(), true);
      } finally {
        release();
      }
      await page.waitForURL(origin + "/mis-reservas");
      await heading(page, "Mis reservas").waitFor();
      assert.ok(await page.getByText(/El historial de reservaciones se incorporará/).isVisible());
      const session = (await context.cookies()).find(({ name }) => name === sessionName);
      assert.equal(session.httpOnly, true);
      assert.equal(session.secure, true);
      assert.equal(session.sameSite, "Lax");
      assert.match(session.value, /^v1\.\d+\.[\w-]{22}\.[\w-]{43}$/);
      assert.equal(sensitiveIn(session.value), false);
      await link(page, "Ir al inicio").click();
      const nav = page.getByRole("navigation", { name: "Navegación pública" });
      await nav.getByRole("link", { name: "Mis reservaciones" }).waitFor();
      assert.doesNotMatch(await nav.innerText(), /cliente-demo@example\.test/);
      await nav.getByRole("link", { name: "Mi perfil" }).click();
      await heading(page, "Perfil").waitFor();
      await page.getByText(demoEmail, { exact: true }).waitFor();
      await page.reload();
      await heading(page, "Perfil").waitFor();
      const reference = await makeGuestReceipt(page);
      assert.match(reference, /^DEMO-/);
      const guest = (await context.cookies()).find(({ name }) => name === receiptName);
      assert.ok(guest.value);
      await page.goto(origin);
      await button(page, "Cerrar sesión").click();
      await nav.getByRole("link", { name: "Iniciar sesión" }).waitFor();
      assert.equal((await context.cookies()).some(({ name }) => name === sessionName), false);
      assert.equal((await context.cookies()).find(({ name }) => name === receiptName).value, guest.value);
      await page.goto(origin + "/reservas/confirmacion");
      assert.equal(await page.getByLabel("Referencia de demostración").innerText(), reference);
      await assertBlocked(page, "/perfil");
      await context.addCookies([{ ...session, value: guest.value }]);
      await assertBlocked(page, "/mis-reservas");
      await context.addCookies([{ ...session, value: session.value.slice(0, -1) + (session.value.endsWith("A") ? "B" : "A") }]);
      await assertBlocked(page, "/perfil");
      await context.clearCookies({ name: sessionName });
      await page.goto(origin + "/login?returnTo=" + encodeURIComponent("//ejemplo.invalid/mis-reservas"));
      await login(page, "/perfil");
      await heading(page, "Perfil").waitFor();
      assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    });
  } else {
    await isolated(async (page, context) => {
      await page.goto(origin + "/login?demo=1&returnTo=https://ejemplo.invalid");
      await login(page, "La autenticación de clientes todavía no está configurada.");
      assert.equal((await context.cookies()).some(({ name }) => name === sessionName), false);
      await page.goto(origin);
      const nav = page.getByRole("navigation", { name: "Navegación pública" });
      await nav.getByRole("link", { name: "Registrarse" }).waitFor();
      assert.equal(await nav.getByRole("link", { name: "Mi perfil" }).count(), 0);
    });
  }
  assert.deepEqual(errors, []);
  console.log(`Chrome ${browser.version()} en ${origin}, modo ${demo ? "demostrativo" : "deshabilitado"}. Formularios, privacidad, teclado, anchos ${widths.join(", ")} y guardas de cuenta verificados.`);
} finally {
  await browser.close();
}
