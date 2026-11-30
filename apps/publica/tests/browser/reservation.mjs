import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const browser = await chromium.launch({ channel: "chrome" });
const confirmation = "/reservas/confirmacion";
const cookieName = "publica-demo-reservation";
const widths = [320, 375, 768, 1440];
const guests = { name: "Invitado de Prueba", email: "demo-guest@example.test", phone: "+52 555 010 1000" };
const catalog = [
  ["casa-oliva", "Casa Oliva", "Reservar mesa", "13:00"],
  ["raiz-norte", "Raíz Norte", "Ir al proceso de reserva", "12:30"],
  ["kumo", "Kumo", "Ir al proceso de reserva", "17:30"],
];
const errors = [];
const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true });
const nameField = (page) => page.getByLabel("Nombre completo", { exact: true });
const email = (page) => page.getByLabel("Correo electrónico", { exact: true });
const phone = (page) => page.getByLabel("Teléfono (opcional)", { exact: true });
const consent = (page) => page.getByRole("checkbox", { name: /Acepto que se usen/ });
const submit = (page) => button(page, "Solicitar reserva de demostración");
const reference = (page) => page.getByLabel("Referencia de demostración");
const reservationPost = (url) => url.pathname.endsWith("/reservar");

function measureContrast(element, backgroundSelector) {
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
  const background = backgroundSelector ? element.closest(backgroundSelector) : element;
  const levels = [luminance(getComputedStyle(element).color), luminance(getComputedStyle(background).backgroundColor)]
    .sort((a, b) => b - a);
  return (levels[0] + 0.05) / (levels[1] + 0.05);
}

function nextThursday(date) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + ((4 - day.getUTCDay() + 6) % 7) + 1);
  return day.toISOString().slice(0, 10);
}

async function isolated(run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|server.render|did not match/i.test(message.text())) errors.push(message.text());
  });
  page.on("request", (request) => {
    const values = [...new URL(request.url()).searchParams.values()];
    if (values.some((value) => Object.values(guests).some((entry) => value.includes(entry)))) {
      errors.push("Se incluyeron datos de contacto en una URL.");
    }
  });
  try { await run(page, context); } finally { await context.close(); }
}

async function choose(page, time) {
  await page.getByRole("radio", { name: time, exact: true }).check();
  await button(page, "Continuar con el contacto").click();
  await heading(page, "Datos de contacto").waitFor();
  assert.match(await page.locator('[aria-current="step"]').innerText(), /Contacto/);
}

async function start(page, slug, displayName, linkName) {
  assert.equal((await page.goto(origin + "/restaurantes/" + slug)).status(), 200);
  await page.getByRole("link", { name: linkName, exact: true }).click();
  await page.waitForURL("**/restaurantes/" + slug + "/reservar");
  await page.getByRole("main").getByText(displayName, { exact: true }).waitFor();
  const field = page.getByLabel("Fecha", { exact: true });
  await field.fill(nextThursday(await field.inputValue()));
  await button(page, "Consultar disponibilidad").click();
  await heading(page, "Horarios de demostración").waitFor();
}

async function fillContact(page, withPhone = true) {
  await nameField(page).fill(guests.name);
  await email(page).fill(guests.email);
  if (withPhone) await phone(page).fill(guests.phone);
  await consent(page).check();
  await button(page, "Revisar solicitud").click();
  await heading(page, "Revisa tu solicitud de demostración").waitFor();
  assert.match(await page.locator('[aria-current="step"]').innerText(), /Revisión/);
}

async function assertConfirmation(page, context, displayName, time) {
  await page.waitForURL(origin + confirmation);
  await heading(page, "Reserva simulada confirmada").waitFor();
  const code = await reference(page).innerText();
  assert.match(code, /^DEMO-[0-9A-F]{32}$/);
  await page.getByText(displayName, { exact: true }).waitFor();
  await page.getByText(time, { exact: true }).waitFor();
  assert.equal(new URL(page.url()).search, "");
  const savedCookie = (await context.cookies()).find(({ name }) => name === cookieName);
  assert.equal(savedCookie.httpOnly, true);
  assert.equal(savedCookie.sameSite, "Lax");
  assert.equal(savedCookie.path, confirmation);
  assert.equal((await context.cookies(origin + "/restaurantes")).some(({ name }) => name === cookieName), false);
  const payload = JSON.parse(Buffer.from(savedCookie.value.split(".")[0], "base64url").toString());
  assert.equal(payload.receipt.reference, code);
  assert.deepEqual(Object.keys(payload.receipt).sort(), [
    "date", "label", "localDate", "partySize", "reference", "restaurantName", "startsAt", "status", "timeZone",
  ]);
  for (const value of Object.values(guests)) {
    assert.equal((await page.locator("main").innerText()).includes(value), false);
    assert.equal(JSON.stringify(payload).includes(value), false);
  }
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  assert.equal(await page.evaluate((name) => document.cookie.includes(name), cookieName), false);
  assert.equal((await page.reload()).status(), 200);
  await heading(page, "Reserva simulada confirmada").waitFor();
  assert.equal(await reference(page).innerText(), code);
}

try {
  await isolated(async (page, context) => {
    const direct = await page.goto(origin + confirmation + "?reference=DEMO-123");
    assert.equal(direct.status(), 200);
    await page.getByText(/Todavía no hay un comprobante/).waitFor();
    assert.equal(await reference(page).count(), 0);
    await context.addCookies([{ name: cookieName, value: "manipulado", domain: new URL(origin).hostname, path: confirmation }]);
    await page.reload();
    await page.getByText(/El comprobante de demostración es incompatible/).waitFor();
    assert.equal(await reference(page).count(), 0);
    assert.equal((await page.goto(origin + "/restaurantes/no-existe/reservar")).status(), 404);
    assert.equal((await page.goto(origin + "/restaurantes/restaurante-demo/reservar")).status(), 200);
    await page.getByRole("main").getByText("Casa Oliva", { exact: true }).waitFor();
    assert.match(await page.getByRole("form", { name: "Consultar horarios reservables" }).getAttribute("action"), /\/casa-oliva\/reservar/);
  });

  for (const [slug, displayName, hrefLabel, time] of catalog) {
    await isolated(async (page, context) => {
      await start(page, slug, displayName, hrefLabel);
      await choose(page, time);
      if (slug === "casa-oliva") {
        await email(page).fill("sin-arroba");
        await phone(page).fill("123");
        await button(page, "Revisar solicitud").click();
        assert.equal(await nameField(page).getAttribute("aria-invalid"), "true");
        assert.equal(await email(page).getAttribute("aria-invalid"), "true");
        assert.equal(await phone(page).getAttribute("aria-invalid"), "true");
        assert.ok(await consent(page).getAttribute("aria-describedby"));
        assert.ok(await page.locator("#contact-email-error").evaluate(measureContrast, "main") >= 4.5);
        assert.equal(await nameField(page).evaluate((node) => node.matches(":focus")), true);
        await page.keyboard.press("Tab");
        assert.equal(await email(page).evaluate((node) => node.matches(":focus-visible")), true);
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          assert.ok((await nameField(page).boundingBox()).height >= 44);
        }
      }
      await fillContact(page, slug !== "kumo");
      await page.getByText(guests.email, { exact: true }).waitFor();
      assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
      if (slug === "casa-oliva") {
        assert.ok(await submit(page).evaluate(measureContrast, null) >= 4.5);
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        }
        await button(page, "Corregir contacto").click();
        assert.equal(await email(page).inputValue(), guests.email);
        await fillContact(page);
        let sent = 0;
        let release;
        const paused = new Promise((resolve) => { release = resolve; });
        await page.route(reservationPost, async (route) => {
          if (route.request().method() === "POST") {
            sent++;
            await paused;
          }
          await route.continue();
        });
        try {
          await submit(page).click();
          await page.getByRole("status").filter({ hasText: "Procesando la solicitud" }).waitFor();
          assert.equal(await submit(page).isDisabled(), true);
          await submit(page).evaluate((element) => element.form.requestSubmit());
        } finally {
          release();
        }
        await assertConfirmation(page, context, displayName, time);
        assert.equal(sent, 1);
      } else {
        await submit(page).click();
        await assertConfirmation(page, context, displayName, time);
      }
    });
  }

  await isolated(async (page, context) => {
    await start(page, ...catalog[0].slice(0, 3));
    await choose(page, "13:00");
    await fillContact(page);
    // Retire the selected slot from the simulated active set by submitting an instant
    // that is absent from the same real mock query, without changing the browser state.
    await page.route(reservationPost, async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      const body = request.postData();
      assert.match(body, /T19:00:00Z/);
      return route.continue({ postData: body.replace("T19:00:00Z", "T19:01:00Z") });
    });
    await submit(page).click();
    await page.getByRole("alert").filter({ hasText: "El horario ya no está disponible" }).waitFor();
    assert.equal((await context.cookies()).some(({ name }) => name === cookieName), false);
    await button(page, "Volver a elegir horario").click();
    await choose(page, "14:30");
    assert.equal(await email(page).inputValue(), guests.email);
    await page.getByLabel("Número de personas", { exact: true }).fill("6");
    await heading(page, "Datos de contacto").waitFor({ state: "detached" });
    await button(page, "Consultar disponibilidad").click();
    await choose(page, "17:00");
    assert.equal(await email(page).inputValue(), "");
  });

  await isolated(async (page, context) => {
    const assets = new Set();
    page.on("response", (response) => {
      if (response.ok() && ["script", "stylesheet"].includes(response.request().resourceType())) assets.add(response.url());
    });
    assert.equal((await page.goto(origin + "/restaurantes/casa-oliva/reservar")).status(), 200);
    await heading(page, "Reservar una mesa").waitFor();
    const thursday = nextThursday(await page.getByLabel("Fecha", { exact: true }).inputValue());
    assert.equal((await page.goto(origin + "/restaurantes/casa-oliva/reservar?date=" + thursday + "&partySize=2")).status(), 200);
    await heading(page, "Horarios de demostración").waitFor();
    await page.waitForLoadState("networkidle");
    assert.ok(assets.size > 0);
    for (const url of assets) {
      const asset = await context.request.get(url);
      assert.ok(asset.ok(), url);
      assert.doesNotMatch(await asset.text(), /gjs-editor-cont|\.gjs-pn-btn|node_modules[\\/]grapesjs[\\/]/, url);
      await asset.dispose();
    }
    console.log(`${assets.size} recursos públicos inspeccionados sin GrapesJS.`);
  });

  assert.deepEqual(errors, []);
  console.log(`Chrome ${browser.version()} en ${origin}. Tres reservas simuladas, validación, envío único, horario agotado, comprobantes, privacidad, teclado, HTTP 404 y anchos ${widths.join(", ")} comprobados.`);
} finally {
  await browser.close();
}
