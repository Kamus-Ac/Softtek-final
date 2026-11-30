import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const media = new Set();
const names = ["Casa Oliva", "Raíz Norte", "Kumo"];

function observe(page, trackPublicAssets = false) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|server rendered/i.test(message.text())) errors.push(message.text());
  });
  if (trackPublicAssets) {
    page.on("response", (response) => {
      if (response.ok() && ["stylesheet", "script"].includes(response.request().resourceType())) media.add(response.url());
    });
  }
}

const home = (page) => page.goto(origin);
const searchBox = (page) => page.getByRole("searchbox", { name: "Nombre o descripción" });
const citySelect = (page) => page.getByRole("combobox", { name: "Ciudad" });
const publicMain = (page) => page.getByRole("main");
const location = (page) => new URL(page.url());
const cards = (page) => publicMain(page).locator("article h3");

async function results(page, expected) {
  await page.getByRole("heading", { name: "Directorio de restaurantes" }).waitFor();
  if (expected.length) {
    // Clearing filters keeps the same heading while Next.js replaces the result list.
    await cards(page).filter({ hasText: expected.at(-1) }).waitFor();
  } else {
    await publicMain(page).getByText(/No encontramos restaurantes que coincidan/).waitFor();
  }
  assert.deepEqual(await cards(page).allTextContents(), expected);
}

async function submit(page, query = "", city = "") {
  await searchBox(page).fill(query);
  await citySelect(page).selectOption(city);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
}

async function fitsViewport(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
}

try {
  const session = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  session.setDefaultTimeout(10000);
  const page = await session.newPage();
  observe(page, true);
  const response = await home(page);
  assert.equal(response.status(), 200);
  assert.match(await response.text(), /Casa Oliva.*Raíz Norte.*Kumo/s);
  assert.deepEqual(await cards(page).allTextContents(), names);
  assert.deepEqual(await citySelect(page).locator("option").allTextContents(), [
    "Todas las ciudades", "Monterrey", "San Pedro Garza García",
  ]);
  const cardImage = publicMain(page).locator("article img").first();
  assert.match(await cardImage.getAttribute("alt"), /demostración/);
  await cardImage.scrollIntoViewIfNeeded();
  await cardImage.evaluate((image) => image.decode());

  for (const name of names) {
    await publicMain(page).getByRole("link", { name, exact: true }).click();
    await page.getByRole("heading", { name, exact: true, level: 1 }).waitFor();
    await page.goBack();
    await searchBox(page).waitFor();
  }

  await home(page);
  // Traverse the public navigation before reaching the form by keyboard.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    if (await searchBox(page).evaluate((element) => document.activeElement === element)) break;
  }
  assert.ok(await searchBox(page).evaluate((element) =>
    document.activeElement === element && element.matches(":focus-visible") && getComputedStyle(element).outlineWidth === "2px"));
  await page.keyboard.type("Casa Oliva");
  await page.keyboard.press("Enter");
  await results(page, ["Casa Oliva"]);
  assert.equal(location(page).searchParams.get("query"), "Casa Oliva");
  await page.reload();
  await results(page, ["Casa Oliva"]);
  await page.goBack();
  await searchBox(page).waitFor();

  await submit(page, "  MÁIZ   TATEMADO  ");
  await results(page, ["Raíz Norte"]);
  assert.equal(await publicMain(page).getByText("MÁIZ TATEMADO", { exact: true }).count(), 1);
  await home(page);
  await submit(page, "", "San Pedro Garza García");
  await results(page, ["Casa Oliva"]);
  assert.equal(location(page).searchParams.get("city"), "San Pedro Garza García");
  await home(page);
  await submit(page, "té verde", "Monterrey");
  await results(page, ["Kumo"]);
  await home(page);
  await page.getByRole("link", { name: "Japonesa", exact: true }).click();
  await results(page, ["Kumo"]);
  assert.equal(location(page).searchParams.get("cuisine"), "Japonesa");
  await home(page);
  await submit(page, "sin resultados & + 100%");
  await results(page, []);
  assert.equal(location(page).searchParams.get("query"), "sin resultados & + 100%");
  await page.getByRole("link", { name: "Quitar filtros" }).click();
  await results(page, names);
  await home(page);
  await submit(page, "   ");
  await results(page, names);
  await page.goto(origin + "/restaurantes?query=Casa+Oliva&query=Kumo&partySize=3&cuisine=%FF");
  await results(page, names);

  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await home(page);
    await fitsViewport(page);
    assert.ok(await searchBox(page).isVisible());
    assert.ok(await citySelect(page).isVisible());
    await page.getByRole("link", { name: "Ver todos los restaurantes" }).click();
    await results(page, names);
    await fitsViewport(page);
  }
  assert.ok(media.size > 0);
  for (const url of media) {
    assert.equal(new URL(url).origin, origin);
    const asset = await session.request.get(url);
    assert.ok(asset.ok(), url);
    assert.doesNotMatch(await asset.text(), /gjs-editor-cont|\.gjs-pn-btn|node_modules[\/]grapesjs[\/]/, url);
  }
  console.log("Portada, búsqueda, teclado, historial, fichas, 320/375/768/1440 px y aislamiento de GrapesJS comprobados.");

  const draft = readFileSync(new URL("../fixtures/page-builder/basico.json", import.meta.url), "utf8");
  const builder = await browser.newContext({ storageState: { cookies: [], origins: [{
    origin, localStorage: [{ name: "softtek.publica.page-draft:rest-casa-oliva", value: draft }],
  }] } });
  const editor = await builder.newPage();
  observe(editor);
  await editor.goto(origin + "/editor/demo-restaurant");
  await editor.getByRole("button", { name: "Guardar borrador" }).waitFor();
  await editor.frameLocator("iframe.gjs-frame").locator(".builder-cover").waitFor();
  await editor.getByRole("link", { name: "Abrir vista previa" }).click();
  await editor.locator("[data-page-root] .builder-cover").waitFor();
  assert.deepEqual(errors, []);
  console.log("Recuperación del fixture en el editor y la vista previa comprobada.", await browser.version());
  await builder.close();
  await session.close();

  if (process.argv.includes("--check-no-js")) {
    const withoutJS = await browser.newContext({ javaScriptEnabled: false });
    const native = await withoutJS.newPage();
    await home(native);
    await submit(native, "", "Monterrey");
    await results(native, ["Raíz Norte", "Kumo"]);
    await withoutJS.close();
    console.log("Envío nativo sin JavaScript comprobado.");
  }
} finally {
  await browser.close();
}
