import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const browser = await chromium.launch({ channel: "chrome" });
const widths = [320, 375, 768, 1440];
const editorPath = "/editor/demo-restaurant";
const draftKey = "softtek.publica.page-draft:rest-casa-oliva";
const fixture = JSON.parse(readFileSync(new URL("../fixtures/page-builder/basico.json", import.meta.url), "utf8"));
const catalog = [
  { slug: "casa-oliva", name: "Casa Oliva", item: "Panna cotta de vainilla", email: "casa-oliva@example.com",
    address: "Paseo de la Oliva Imaginaria", interval: "13:00–16:00 · 18:30–22:30", custom: true },
  { slug: "raiz-norte", name: "Raíz Norte", item: "Coliflor con mole de semillas", email: "raiz-norte@example.com",
    address: "Andador del Maíz Imaginario", interval: "12:30–23:30" },
  { slug: "kumo", name: "Kumo", item: "Donburi de salmón", email: "kumo@example.com",
    address: "Pasaje de la Nube Imaginaria", interval: "17:30–00:30 (día siguiente)" },
];
const pathFor = (slug) => "/restaurantes/" + slug;
const root = (page) => page.locator("[data-page-root]");
const at = (page, path) => page.goto(origin + path);
const link = (page, name) => page.getByRole("link", { name, exact: true });
const booking = (page, custom) => link(page, custom ? "Reservar mesa" : "Ir al proceso de reserva");
const errors = [];

async function withProfile(settings, run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, ...settings });
  context.setDefaultTimeout(15000);
  context.on("page", (page) => {
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat|server.render|did not match/i.test(message.text())) errors.push(message.text());
    });
  });
  try { await run(context); } finally { await context.close(); }
}

async function details(page, { slug, name, email, address, interval, item, custom }) {
  const main = page.getByRole("main");
  await main.getByRole("heading", { name, level: 1, exact: true }).waitFor();
  assert.equal(await main.getByRole("heading", { level: 1 }).count(), 1);
  assert.equal(await root(page).count(), custom ? 1 : 0);
  await main.getByRole("heading", { name: "Horarios comerciales", exact: true }).waitFor();
  await main.getByRole("heading", { name: "Menú de " + name, exact: true }).waitFor();
  await main.getByText(item, { exact: true }).waitFor();
  await main.getByText("No disponible", { exact: false }).first().waitFor();
  await main.getByText(email, { exact: true }).waitFor();
  await main.getByText(address, { exact: false }).waitFor();
  await main.getByText(interval, { exact: true }).first().waitFor();
  await main.getByText("Cerrado", { exact: true }).first().waitFor();
  await main.getByRole("img", { name: /Ilustración/ }).waitFor();
  assert.equal(await booking(page, custom).getAttribute("href"), pathFor(slug) + "/reservar");
  assert.equal(await page.title(), name + " | Plataforma de restaurantes");
  assert.ok((await page.locator('meta[name="description"]').getAttribute("content"))?.trim());
}

try {
  await withProfile({}, async (context) => {
    await context.addInitScript((key) => {
      window.profileDraftReads = 0;
      const getItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function (name) {
        if (name === key) window.profileDraftReads++;
        return getItem.call(this, name);
      };
    }, draftKey);
    const page = await context.newPage();
    // Inspect downloaded assets, including hashed production chunks.
    const downloaded = new Set();
    page.on("response", (response) => {
      if (response.ok() && ["script", "stylesheet"].includes(response.request().resourceType())) {
        downloaded.add(response.url());
      }
    });
    for (const restaurant of catalog) {
      for (const from of ["/", "/restaurantes"]) {
        assert.equal((await at(page, from)).status(), 200);
        await link(page, restaurant.name).click();
        await page.waitForURL("**" + pathFor(restaurant.slug));
        await details(page, restaurant);
      }
      const direct = await page.reload();
      assert.equal(direct.status(), 200);
      const html = await direct.text();
      assert.match(html, new RegExp(`<h1[^>]*>${restaurant.name}</h1>`));
      assert.equal(html.includes('data-page-root=""'), !!restaurant.custom);
      await details(page, restaurant);
      await link(page, "Plataforma de restaurantes").focus();
      for (let count = 0; count < 10 && !await booking(page, restaurant.custom).evaluate((el) => el.matches(":focus")); count++) {
        await page.keyboard.press("Tab");
      }
      assert.equal(await booking(page, restaurant.custom).evaluate((el) => {
        const style = getComputedStyle(el);
        return el.matches(":focus-visible") && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
      }), true);
      await page.keyboard.press("Enter");
      await page.waitForURL("**" + pathFor(restaurant.slug) + "/reservar");
      await page.getByRole("heading", { name: "Reservar una mesa" }).waitFor();
      await link(page, "Volver al directorio").click();
      await page.getByRole("heading", { name: "Directorio de restaurantes" }).waitFor();
    }
    assert.equal((await at(page, pathFor("restaurante-demo"))).status(), 200);
    await details(page, catalog[0]);
    assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
    assert.equal((await page.request.get(origin + pathFor("restaurante-demo") + "/reservar")).status(), 200);
    for (const suffix of ["", "/reservar"]) {
      assert.equal((await page.request.get(origin + pathFor("no-existe") + suffix)).status(), 404);
    }

    const nav = page.getByRole("navigation", { name: "Navegación pública" });
    const navStyle = await nav.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
    assert.equal(await root(page).locator(".demo-hero").evaluate((el) => getComputedStyle(el).backgroundColor), "rgb(232, 238, 223)");
    assert.equal(await nav.evaluate((el) => !!el.closest("[data-page-renderer]")), false);
    assert.equal((await at(page, pathFor("kumo"))).status(), 200);
    assert.deepEqual(await nav.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]), navStyle);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      for (const restaurant of catalog) {
        assert.equal((await at(page, pathFor(restaurant.slug))).status(), 200);
        await details(page, restaurant);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        assert.equal(await page.locator("main").evaluate((el) => el.scrollWidth), width);
        if (restaurant.custom) assert.equal(await root(page).evaluate((el) => el.scrollWidth), width);
        assert.equal(await page.evaluate(() => window.profileDraftReads), 0);
        assert.equal(await page.evaluate(() => localStorage.length), 0);
        assert.equal(await page.locator("iframe.gjs-frame").count(), 0);
      }
    }
    await page.waitForLoadState("networkidle");
    assert.ok(downloaded.size > 0);
    for (const url of downloaded) {
      assert.doesNotMatch(url, /grapesjs/i);
      // Chrome can discard a response body after navigating. Re-read the exact asset URL.
      const asset = await context.request.get(url);
      assert.equal(asset.ok(), true, url);
      assert.doesNotMatch(await asset.text(), /gjs-editor-cont|\.gjs-pn-btn|node_modules[\\/]grapesjs[\\/]/, url);
      await asset.dispose();
    }
    console.log(`Navegación, SSR, alias, HTTP 404, foco, estilos, anchos ${widths.join(", ")} y ${downloaded.size} recursos públicos comprobados.`);
  });

  await withProfile({ storageState: { cookies: [], origins: [{
    origin, localStorage: [{ name: draftKey, value: JSON.stringify(fixture) }],
  }] } }, async (context) => {
    const page = await context.newPage();
    const revision = (n) => page.getByText(new RegExp(`Revisión ${n}(?:$| ·)`)).waitFor();
    const publicPath = pathFor("casa-oliva");
    const title = "Borrador local editado en Fase 2.4";
    const publicResponse = await at(page, publicPath);
    assert.equal(publicResponse.status(), 200);
    await details(page, catalog[0]);
    const publishedBefore = await root(page).innerText();
    assert.equal((await at(page, editorPath)).status(), 200);
    await revision(1);
    const frame = page.frameLocator("iframe.gjs-frame");
    const heading = frame.locator(".demo-hero h1");
    assert.equal(await heading.innerText(), "Bienvenidos al restaurante");
    await heading.dblclick();
    await heading.locator("xpath=self::*[@contenteditable='true']").waitFor();
    await heading.press("Control+a");
    await page.keyboard.insertText(title);
    await frame.locator(".demo-hero p").click();
    await page.getByRole("button", { name: "Guardar borrador", exact: true }).click();
    await revision(2);
    await page.reload();
    await revision(2);
    assert.equal(await heading.innerText(), title);
    await link(page, "Abrir vista previa").click();
    await revision(2);
    await root(page).getByRole("heading", { name: title, exact: true }).waitFor();
    assert.equal((await at(page, publicPath)).status(), 200);
    assert.equal(await root(page).innerText(), publishedBefore);
    assert.equal(await page.getByRole("heading", { name: title, exact: true }).count(), 0);
    console.log("El editor recuperó y guardó la revisión local. La vista previa cambió y la ficha pública conservó su contenido.");
  });
  assert.deepEqual(errors, []);
  console.log(`Chrome ${browser.version()} en ${origin}. Sin errores observados de ejecución, SSR o hidratación.`);
} finally {
  await browser.close();
}
