import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const checkWithoutJavaScript = process.argv.includes("--no-js");
const browser = await chromium.launch({ channel: "chrome" });
const timeZone = "America/Mexico_City";
const homeZone = "Pacific/Kiritimati";
const widths = [320, 375, 768, 1440];
const restaurants = [
  { slug: "casa-oliva", name: "Casa Oliva", link: "Reservar mesa", labels: ["13:00", "14:30", "17:00"] },
  { slug: "raiz-norte", name: "Raíz Norte", link: "Ir al proceso de reserva", labels: ["12:30", "15:00"] },
  { slug: "kumo", name: "Kumo", link: "Ir al proceso de reserva", labels: ["17:30"] },
];
const errors = [];
const path = (slug = "casa-oliva") => "/restaurantes/" + slug + "/reservar";
const date = (page) => page.getByLabel("Fecha", { exact: true });
const partySize = (page) => page.getByLabel("Número de personas", { exact: true });
const submit = (page) => page.getByRole("button", { name: "Consultar disponibilidad", exact: true });
const summary = (page) => page.getByRole("heading", { name: "Selección preliminar", exact: true });
const results = (page) => page.getByRole("region", { name: "Horarios de demostración", exact: true });
const slots = (page) => results(page).getByRole("radio");
const empty = (page) => results(page).getByRole("status").filter({ hasText: "no devolvió horarios" });
const waitForQuery = (page, slug, localDate, people) => page.waitForURL((url) =>
  url.pathname === path(slug) && url.searchParams.get("date") === localDate && url.searchParams.get("partySize") === people);

function nextWeekday(today, weekday) {
  const day = new Date(today + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + ((weekday - day.getUTCDay() + 6) % 7) + 1);
  return day.toISOString().slice(0, 10);
}

async function isolated(options, test) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: homeZone, ...options });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|server.render|did not match/i.test(message.text())) errors.push(message.text());
  });
  try { await test(page, context); } finally { await context.close(); }
}

async function assertSlots(page, expected) {
  await results(page).waitFor();
  if (expected.length) await slots(page).first().waitFor();
  else await empty(page).waitFor();
  assert.deepEqual(await results(page).locator("label time").allTextContents(), expected);
}

async function submitQuery(page, slug, localDate, people) {
  await date(page).fill(localDate);
  await partySize(page).fill(people);
  await submit(page).click();
  await waitForQuery(page, slug, localDate, people);
}

try {
  let thursday;
  await isolated({}, async (page) => {
    for (const restaurant of restaurants) {
      assert.equal((await page.goto(origin + "/restaurantes/" + restaurant.slug)).status(), 200);
      await page.getByRole("link", { name: restaurant.link, exact: true }).click();
      await page.waitForURL("**" + path(restaurant.slug));
      await page.getByRole("heading", { name: "Reservar una mesa" }).waitFor();
      const header = page.getByRole("main").locator("header");
      await header.getByText(restaurant.name, { exact: true }).waitFor();
      await header.getByText(timeZone, { exact: true }).waitFor();
      assert.equal(await date(page).inputValue(), await date(page).getAttribute("min"));
      assert.equal(await partySize(page).inputValue(), "2");
      assert.equal(await results(page).count(), 0);
      thursday = nextWeekday(await date(page).inputValue(), 4);
      await submitQuery(page, restaurant.slug, thursday, "2");
      await assertSlots(page, restaurant.labels);
    }

    const alias = await page.goto(origin + path("restaurante-demo"));
    assert.equal(alias.status(), 200);
    await page.getByRole("main").getByText("Casa Oliva", { exact: true }).waitFor();
    const today = await date(page).getAttribute("min");
    const serverClock = await alias.headerValue("date");
    if (serverClock) {
      assert.equal(today, new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(new Date(serverClock)));
    }
    assert.equal(await page.getByRole("link", { name: "Ficha del restaurante" }).getAttribute("href"), "/restaurantes/casa-oliva");
    await date(page).fill(thursday);
    await partySize(page).focus();
    await page.keyboard.press("Tab");
    assert.equal(await submit(page).evaluate((node) => node.matches(":focus-visible")), true);
    await page.keyboard.press("Enter");
    await waitForQuery(page, "casa-oliva", thursday, "2");
    await assertSlots(page, restaurants[0].labels);
    await submit(page).focus();
    await page.keyboard.press("Tab");
    const first = slots(page).first();
    assert.equal(await first.evaluate((node) => node.matches(":focus-visible") && getComputedStyle(node).outlineStyle !== "none"), true);
    await page.keyboard.press("Space");
    await summary(page).waitFor();
    assert.equal(await first.isChecked(), true);
    const details = page.getByRole("region", { name: "Horarios de demostración" }).locator("dl");
    assert.deepEqual(await details.locator("dd").allTextContents(), [
      "Casa Oliva", new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "UTC" }).format(new Date(thursday)),
      "2", "13:00", timeZone,
    ]);
    await page.keyboard.press("ArrowDown");
    assert.equal(await slots(page).nth(1).isChecked(), true);
    assert.equal(await details.locator("time").getAttribute("datetime"), thursday + "T20:30:00Z");
    assert.equal(await page.locator('a[href="/reservas/confirmacion"]').count(), 0);

    await partySize(page).fill("6");
    await summary(page).waitFor({ state: "detached" });
    assert.equal(await slots(page).count(), 0);
    await submit(page).click();
    await waitForQuery(page, "casa-oliva", thursday, "6");
    await assertSlots(page, ["17:00"]);
    await slots(page).first().check();
    await summary(page).waitFor();
    const monday = nextWeekday(today, 1);
    await date(page).fill(monday);
    await summary(page).waitFor({ state: "detached" });
    await submit(page).click();
    await waitForQuery(page, "casa-oliva", monday, "6");
    await assertSlots(page, []);

    await page.goBack();
    await waitForQuery(page, "casa-oliva", thursday, "6");
    await assertSlots(page, ["17:00"]);
    assert.equal(await slots(page).first().isChecked(), false);
    await page.goForward();
    await waitForQuery(page, "casa-oliva", monday, "6");
    await assertSlots(page, []);
    assert.equal((await page.reload()).status(), 200);
    await assertSlots(page, []);
    assert.equal(await date(page).inputValue(), monday);
    assert.equal(await partySize(page).inputValue(), "6");

    const invalidQueries = [
      ["date=2036-02-30&partySize=2", date(page)],
      ["date=2000-01-01&partySize=2", date(page)],
      [`date=${thursday}&date=${thursday}&partySize=2`, date(page)],
      [`date=${thursday}&partySize=2&partySize=3`, partySize(page)],
      [`date=${thursday}&partySize=2.5`, partySize(page)],
    ];
    for (const [params, field] of invalidQueries) {
      assert.equal((await page.goto(origin + path() + "?" + params)).status(), 200);
      await page.getByRole("alert").filter({ hasText: "Corrige los campos" }).waitFor();
      assert.equal(await field.getAttribute("aria-invalid"), "true");
      assert.ok(await field.getAttribute("aria-describedby"));
      assert.equal(await slots(page).count(), 0);
    }

    assert.equal((await page.goto(origin + path() + `?date=${thursday}&partySize=2&restaurantId=rest-kumo`)).status(), 200);
    await assertSlots(page, restaurants[0].labels);
    assert.equal((await page.request.get(origin + path("no-existe") + `?date=${thursday}&partySize=2`)).status(), 404);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await slots(page).first().check();
      await summary(page).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok((await submit(page).boundingBox()).height >= 44);
      assert.ok((await slots(page).first().locator("..").boundingBox()).height >= 44);
    }
  });

  await isolated({}, async (page, context) => {
    const assets = new Set();
    page.on("response", (response) => {
      if (response.ok() && ["script", "stylesheet"].includes(response.request().resourceType())) assets.add(response.url());
    });
    assert.equal((await page.goto(origin + path() + `?date=${thursday}&partySize=2`)).status(), 200);
    await assertSlots(page, restaurants[0].labels);
    await page.waitForLoadState("networkidle");
    assert.ok(assets.size > 0);
    for (const url of assets) {
      assert.doesNotMatch(url, /grapesjs/i);
      const asset = await context.request.get(url);
      assert.equal(asset.ok(), true, url);
      assert.doesNotMatch(await asset.text(), /gjs-editor-cont|\.gjs-pn-btn|node_modules[\\/]grapesjs[\\/]/, url);
      await asset.dispose();
    }
    console.log(`${assets.size} recursos inspeccionados en una carga directa de disponibilidad.`);
  });

  if (checkWithoutJavaScript) {
    await isolated({ javaScriptEnabled: false }, async (page) => {
      assert.equal((await page.goto(origin + path("kumo"))).status(), 200);
      await submitQuery(page, "kumo", thursday, "2");
      await assertSlots(page, restaurants[2].labels);
      await submitQuery(page, "kumo", thursday, "7");
      await assertSlots(page, []);
      console.log("Formulario GET y resultados comprobados con JavaScript desactivado.");
    });
  }
  assert.deepEqual(errors, []);
  console.log(`Chrome ${browser.version()} en ${origin}. Consulta, selección, historial, alias, HTTP 404, foco y anchos ${widths.join(", ")} sin errores observados de SSR o hidratación.`);
} finally {
  await browser.close();
}
