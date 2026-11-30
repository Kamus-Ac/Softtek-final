import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../helpers/page-renderer-loader.mjs";
import { directoryCatalog } from "../fixtures/directory-catalog.mjs";

// React renders the same directory with isolated data, outside the Next.js router.
const nextComponents = new Map(["next/form", "next/image", "next/link"].map((specifier) => {
  const target = import.meta.resolve(specifier + ".js");
  const bridge = `import component from ${JSON.stringify(target)}; export default component.default ?? component;`;
  return [specifier, "data:text/javascript," + encodeURIComponent(bridge)];
}));
registerHooks({
  resolve(specifier, context, nextResolve) {
    const bridge = nextComponents.get(specifier);
    if (bridge) return { url: bridge, shortCircuit: true };
    if (specifier.startsWith("@/")) {
      const tsx = new URL(`../../src/${specifier.slice(2)}.tsx`, import.meta.url);
      if (existsSync(tsx)) return nextResolve(tsx.href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { RestaurantDirectoryScreen } = await import("../../src/features/discovery/components/RestaurantDirectoryScreen.tsx");
const { getRestaurantDirectory } = await import("../../src/features/discovery/services/get-restaurant-directory.ts");
const { createMockRestaurantService } = await import("../../src/features/restaurants/services/mock-restaurant-service.ts");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const base = origin + "/restaurantes";
const browser = await chromium.launch({ channel: "chrome" });
const name = (i) => `Restaurante de prueba ${String(i).padStart(2, "0")}`;
const form = (page) => page.getByRole("search", { name: "Buscar restaurantes" });
const query = (page) => form(page).getByRole("searchbox", { name: "Nombre o descripción" });
const city = (page) => form(page).getByRole("combobox", { name: "Ciudad" });
const cuisine = (page, name) => form(page).getByRole("checkbox", { name, exact: true });
const sort = (page) => form(page).getByRole("combobox", { name: "Ordenar por" });
const paginator = (page) => page.getByRole("navigation", { name: "Paginación de restaurantes" });
const heading = (page) => page.getByRole("heading", { name: "Directorio de restaurantes", level: 1 });
const cards = (page) => page.getByRole("main").locator("article h3");
const errors = [];

async function expectCards(page, expected) {
  await heading(page).waitFor();
  await page.waitForFunction((names) => {
    const headings = [...document.querySelectorAll("main article h3")].map((node) => node.textContent);
    return JSON.stringify(headings) === JSON.stringify(names);
  }, expected);
  assert.deepEqual(await cards(page).allTextContents(), expected);
}

async function submit(page) {
  await form(page).getByRole("button", { name: "Buscar", exact: true }).click();
}

async function fitsViewport(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
}

async function installSyntheticCatalog(context, catalog, stylesheets) {
  const service = createMockRestaurantService(catalog);
  await context.route(`${base}**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/restaurantes" || !route.request().isNavigationRequest()) return route.continue();
    const params = Object.fromEntries([...new Set(url.searchParams.keys())].map((key) => {
      const values = url.searchParams.getAll(key);
      return [key, values.length === 1 ? values[0] : values];
    }));
    const directory = await getRestaurantDirectory(service, params);
    const html = createElement("html", { lang: "es-MX" },
      createElement("head", null,
        createElement("meta", { charSet: "utf-8" }),
        createElement("meta", { name: "viewport", content: "width=device-width, initial-scale=1" }),
        stylesheets.map((href) => createElement("link", { key: href, rel: "stylesheet", href }))),
      createElement("body", null, createElement("div", { className: "mx-auto w-full max-w-5xl px-4 py-8 sm:px-6" },
        createElement(RestaurantDirectoryScreen, directory))));
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + renderToStaticMarkup(html) });
  });
}

try {
  const session = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  session.setDefaultTimeout(10000);
  const page = await session.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat|server rendered/i.test(message.text())) errors.push(message.text());
  });
  const assets = new Set();
  page.on("response", (response) => {
    if (response.ok() && ["stylesheet", "script"].includes(response.request().resourceType())) assets.add(response.url());
  });
  const demo = ["Casa Oliva", "Raíz Norte", "Kumo"];
  assert.equal((await page.goto(base)).status(), 200);
  await expectCards(page, demo);
  assert.equal(await paginator(page).count(), 0);
  const stylesheets = await page.locator('link[rel="stylesheet"]').evaluateAll((links) => links.map((link) => link.href));
  assert.ok(stylesheets.length > 0);

  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    if (await query(page).evaluate((element) => document.activeElement === element)) break;
  }
  assert.ok(await query(page).evaluate((element) => document.activeElement === element && element.matches(":focus-visible")
    && getComputedStyle(element).outlineWidth === "2px"));
  await page.keyboard.type("Casa Oliva");
  await page.keyboard.press("Enter");
  await expectCards(page, ["Casa Oliva"]);
  await page.reload();
  await expectCards(page, ["Casa Oliva"]);
  assert.equal(await query(page).inputValue(), "Casa Oliva");
  await query(page).fill("");
  await city(page).selectOption("Monterrey");
  await submit(page);
  await expectCards(page, ["Raíz Norte", "Kumo"]);
  await page.goBack();
  await expectCards(page, ["Casa Oliva"]);

  await page.goto(origin);
  await page.getByRole("link", { name: "Japonesa", exact: true }).click();
  await expectCards(page, ["Kumo"]);
  assert.ok(await cuisine(page, "Japonesa").isChecked());
  await city(page).selectOption("San Pedro Garza García");
  await submit(page);
  await page.getByText(/No encontramos restaurantes que coincidan/).waitFor();
  assert.equal(new URL(page.url()).searchParams.get("cuisine"), "Japonesa");
  await page.getByRole("link", { name: "Quitar filtros" }).click();
  await expectCards(page, demo);
  assert.equal(await city(page).inputValue(), "");
  assert.equal(await form(page).locator('input[name="cuisine"]:checked').count(), 0);
  await page.getByRole("link", { name: "Raíz Norte", exact: true }).click();
  await page.getByRole("heading", { name: "Raíz Norte", exact: true, level: 1 }).waitFor();
  await page.goBack();
  await expectCards(page, demo);

  await query(page).fill("a");
  await city(page).selectOption("Monterrey");
  await cuisine(page, "Japonesa").focus();
  await page.keyboard.press("Space");
  assert.ok(await cuisine(page, "Japonesa").isChecked());
  await cuisine(page, "Mexicana").check();
  await sort(page).selectOption("name-asc");
  await submit(page);
  await expectCards(page, ["Kumo", "Raíz Norte"]);
  const shared = page.url();
  assert.deepEqual(new URL(shared).searchParams.getAll("cuisine"), ["Japonesa", "Mexicana"]);
  await page.reload();
  await expectCards(page, ["Kumo", "Raíz Norte"]);
  assert.equal(await query(page).inputValue(), "a");
  assert.equal(await city(page).inputValue(), "Monterrey");
  assert.ok(await cuisine(page, "Mexicana").isChecked());
  assert.ok(await cuisine(page, "Japonesa").isChecked());
  await sort(page).selectOption("name-desc");
  await submit(page);
  await expectCards(page, ["Raíz Norte", "Kumo"]);
  await page.goBack();
  await expectCards(page, ["Kumo", "Raíz Norte"]);
  assert.equal(await sort(page).inputValue(), "name-asc");
  assert.ok(await cuisine(page, "Japonesa").isChecked());
  assert.ok(await cuisine(page, "Mexicana").isChecked());
  await page.goto(shared.replace("name-asc", "name-desc"));
  await expectCards(page, ["Raíz Norte", "Kumo"]);
  const remove = async (label) => {
    const link = page.getByRole("link", { name: label, exact: true });
    const href = await link.getAttribute("href");
    await link.click();
    await page.waitForURL(origin + href);
    await link.waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).searchParams.has("page"), false);
    assert.equal(await sort(page).inputValue(), "name-desc");
  };
  await remove("Quitar filtro de cocina Japonesa");
  await expectCards(page, ["Raíz Norte"]);
  assert.deepEqual(new URL(page.url()).searchParams.getAll("cuisine"), ["Mexicana"]);
  await remove("Quitar filtro de texto a");
  assert.equal(await query(page).inputValue(), "");
  await remove("Quitar filtro de ciudad Monterrey");
  assert.equal(await city(page).inputValue(), "");
  await page.getByRole("link", { name: "Quitar filtros", exact: true }).click();
  await expectCards(page, ["Raíz Norte", "Kumo", "Casa Oliva"]);
  assert.equal(new URL(page.url()).search, "?sort=name-desc");
  assert.equal(await page.getByRole("list", { name: "Criterios de búsqueda" }).count(), 0);
  await sort(page).selectOption("default");
  await submit(page);
  await expectCards(page, demo);

  await page.goto(base + "?city=Desconocida&cuisine=No+catalogada&sort=name-desc&sort=name-asc");
  await page.getByText(/No encontramos restaurantes que coincidan/).waitFor();
  assert.equal(await sort(page).inputValue(), "default");
  assert.equal(await city(page).inputValue(), "Desconocida");
  assert.ok(await cuisine(page, "No catalogada (fuera del catálogo)").isChecked());
  assert.ok(await cuisine(page, "Japonesa").isVisible());
  await page.getByRole("link", { name: "Quitar filtro de cocina No catalogada" }).click();
  await page.waitForURL(base + "?city=Desconocida");
  await cuisine(page, "No catalogada (fuera del catálogo)").waitFor({ state: "hidden" });

  for (const params of ["page=-2", "page=2&page=4", "page=9007199254740992"]) {
    await page.goto(base + "?" + params);
    await expectCards(page, demo);
  }
  await page.goto(base + "?city=Monterrey&page=9");
  await page.getByText("La página 9 no está disponible.").waitFor();
  assert.equal(await cards(page).count(), 0);
  const repair = page.getByRole("link", { name: "Ir a la página 1" });
  assert.equal(await repair.getAttribute("href"), "/restaurantes?city=Monterrey");
  await repair.click();
  await expectCards(page, ["Raíz Norte", "Kumo"]);

  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base);
    await expectCards(page, demo);
    await fitsViewport(page);
    assert.ok(await city(page).isVisible());
  }
  const contrast = await form(page).getByRole("button", { name: "Buscar", exact: true }).evaluate((button) => {
    const style = getComputedStyle(button);
    const context = document.createElement("canvas").getContext("2d");
    function luminance(color) {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
        const s = value / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    }
    const levels = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
    return (levels[0] + 0.05) / (levels[1] + 0.05);
  });
  assert.ok(contrast >= 4.5);
  for (const url of assets) {
    assert.equal(new URL(url).origin, origin);
    const asset = await session.request.get(url);
    assert.ok(asset.ok(), url);
    assert.doesNotMatch(await asset.text(), /gjs-editor-cont|\.gjs-pn-btn|node_modules[\/]grapesjs[\/]/, url);
  }
  assert.deepEqual(errors, []);
  console.log("Directorio de Next.js, teclado, historial, URL, 320/375/768/1440 px y aislamiento de GrapesJS. Contraste Buscar:", contrast.toFixed(2));

  const isolated = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 900 } });
  await installSyntheticCatalog(isolated, directoryCatalog, stylesheets);
  const multi = await isolated.newPage();
  await multi.goto(base + "?city=Monterrey&cuisine=Mexicana");
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(i + 1)));
  await fitsViewport(multi);
  assert.equal(await paginator(multi).getByRole("link", { name: "Anterior" }).getAttribute("aria-disabled"), "true");
  assert.equal(await paginator(multi).locator('[aria-current="page"]').textContent(), "Página 1");
  await paginator(multi).getByRole("link", { name: "Siguiente" }).click();
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(i + 13)));
  assert.equal(new URL(multi.url()).search, "?city=Monterrey&cuisine=Mexicana&page=2");
  await multi.getByText("Mostrando 13–24 de 25 restaurantes").waitFor();
  assert.equal(await paginator(multi).locator('[aria-current="page"]').textContent(), "Página 2");
  await paginator(multi).getByRole("link", { name: "Página 3" }).click();
  await expectCards(multi, [name(25)]);
  assert.equal(await paginator(multi).getByRole("link", { name: "Siguiente" }).getAttribute("aria-disabled"), "true");
  await paginator(multi).getByRole("link", { name: "Anterior" }).click();
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(i + 13)));
  await city(multi).selectOption("Saltillo");
  await submit(multi);
  await expectCards(multi, [name(29), name(30), name(31)]);
  assert.equal(new URL(multi.url()).searchParams.has("page"), false);
  assert.equal(new URL(multi.url()).searchParams.get("cuisine"), "Mexicana");
  await multi.goto(base + "?city=Monterrey&cuisine=Mexicana&page=9");
  await multi.getByRole("link", { name: "Ir a la página 3" }).click();
  await expectCards(multi, [name(25)]);
  await multi.goto(base + "?city=Monterrey&cuisine=Japonesa&cuisine=Mexicana&sort=name-desc");
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(28 - i)));
  await fitsViewport(multi);
  await paginator(multi).getByRole("link", { name: "Siguiente" }).click();
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(16 - i)));
  assert.equal(new URL(multi.url()).searchParams.get("sort"), "name-desc");
  await paginator(multi).getByRole("link", { name: "Siguiente" }).click();
  await expectCards(multi, [name(4), name(3), name(2), name(1)]);
  await multi.getByRole("link", { name: "Quitar filtro de cocina Japonesa" }).click();
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(25 - i)));
  assert.equal(new URL(multi.url()).searchParams.has("page"), false);
  await paginator(multi).getByRole("link", { name: "Siguiente" }).click();
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(13 - i)));
  await sort(multi).selectOption("name-asc");
  await submit(multi);
  await expectCards(multi, Array.from({ length: 12 }, (_, i) => name(i + 1)));
  assert.equal(new URL(multi.url()).searchParams.has("page"), false);
  await isolated.close();
  console.log("Escenario aislado sin JS con 31 registros. Tres páginas, orden global, conservación de criterios y reinicio verificados.");

  const empty = await browser.newContext();
  await installSyntheticCatalog(empty, [], stylesheets);
  const emptyPage = await empty.newPage();
  await emptyPage.goto(base + "?cuisine=Mexicana");
  await emptyPage.getByText("Todavía no hay restaurantes en el catálogo.").waitFor();
  assert.equal(await paginator(emptyPage).count(), 0);
  assert.ok(await city(emptyPage).isDisabled());
  await empty.close();

  if (process.argv.includes("--check-no-js")) {
    const nativeContext = await browser.newContext({ javaScriptEnabled: false });
    const native = await nativeContext.newPage();
    await native.goto(base);
    await city(native).selectOption("Monterrey");
    await cuisine(native, "Mexicana").check();
    await cuisine(native, "Japonesa").check();
    await sort(native).selectOption("name-desc");
    await submit(native);
    await expectCards(native, ["Raíz Norte", "Kumo"]);
    await nativeContext.close();
    console.log("Formulario GET del directorio real comprobado sin JavaScript.");
  }
  await session.close();
} finally {
  await browser.close();
}
