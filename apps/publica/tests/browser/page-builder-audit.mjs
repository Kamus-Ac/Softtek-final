import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../helpers/page-renderer-loader.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const { PageRenderer } = await import("../../src/features/page-builder/renderer/PageRenderer.tsx");
const origin = new URL(process.argv[2] ?? "http://localhost:3000").origin;
const editorPath = "/editor/demo-restaurant";
const previewPath = editorPath + "/preview";
const key = "softtek.publica.page-draft:rest-casa-oliva";
const viewport = { width: 1440, height: 1000 };
const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/page-builder/${name}.json`, import.meta.url), "utf8"));
const complex = fixture("complejo");
const widgets = fixture("widgets");
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];

async function withProfile(draft, task) {
  const context = await browser.newContext({
    viewport,
    ...(draft && { storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: key, value: JSON.stringify(draft) }] }] } }),
  });
  context.setDefaultTimeout(12000);
  context.on("page", (page) => {
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (entry) => {
      if (entry.type() === "error" && /hydrat/i.test(entry.text())) errors.push(entry.text());
    });
  });
  try { return await task(context); } finally { await context.close(); }
}

const at = (page, path = editorPath) => page.goto(origin + path);
const frame = (page) => page.frameLocator("iframe.gjs-frame");
const action = (page, name) => page.getByRole("button", { name, exact: true });
const save = (page) => action(page, "Guardar borrador");
const revision = (page, n) => page.getByText(new RegExp(`Revisión ${n}(?:$| ·)`)).waitFor();
const openPreview = (page) => page.getByRole("link", { name: "Abrir vista previa" });
const returnToEditor = (page) => page.getByRole("link", { name: "Volver al editor" });
const alert = (page, text) => page.getByRole("alert").filter({ hasText: text }).waitFor();
const readLocal = (page) => page.evaluate((key) => localStorage.getItem(key), key);
const title = (page) => frame(page).locator(".demo-hero h1");
const root = (page) => page.locator("[data-page-root]");
const savedState = (page) => page.getByRole("status").filter({ hasText: "Borrador guardado." }).waitFor();

async function editTitle(page, value) {
  const heading = title(page);
  await heading.dblclick();
  await heading.locator("xpath=self::*[@contenteditable='true']").waitFor();
  await heading.press("Control+a");
  await page.keyboard.insertText(value);
  await frame(page).locator(".demo-hero p").click();
}

async function drag(page, label, target, inside = false) {
  const block = page.locator(".gjs-block").getByText(label, { exact: true });
  await block.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const by = await block.boundingBox(), ty = await target.boundingBox();
  assert.ok(by && ty, label);
  const y = by.y + by.height / 2;
  await page.mouse.move(by.x + by.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(by.x - 12, y, { steps: 8 });
  await page.mouse.move(ty.x + Math.min(ty.width / 2, 75), inside ? ty.y + ty.height / 2 : ty.y + ty.height + 4, { steps: 16 });
  await page.waitForTimeout(110);
  await page.mouse.up();
}

async function regression() {
  await withProfile(null, async (context) => {
    await context.addInitScript(() => {
      const tracked = new Set();
      const add = window.addEventListener, remove = window.removeEventListener;
      window.addEventListener = function (type, listener, options) {
        if (type === "beforeunload") tracked.add(listener);
        return add.call(this, type, listener, options);
      };
      window.removeEventListener = function (type, listener, options) {
        if (type === "beforeunload") tracked.delete(listener);
        return remove.call(this, type, listener, options);
      };
      window.auditUnloadCount = () => tracked.size;
    });
    const page = await context.newPage();
    await at(page, previewPath);
    await page.getByText(/Todavía no hay un borrador/).waitFor();
    assert.equal(await readLocal(page), null);
    await returnToEditor(page).click();
    await save(page).waitFor();
    const initialListeners = await page.evaluate(() => window.auditUnloadCount());
    await page.getByText("Bloques", { exact: true }).click();
    assert.equal(await page.locator(".gjs-block").count(), 18);
    for (const [label, selector] of [["Portada", ".builder-cover"], ["Menú dinámico experimental", ".builder-menu"],
      ["Reservaciones", '[data-gjs-type="restaurant-reservation"]']]) {
      await drag(page, label, frame(page).locator(".demo-container > p"));
      await frame(page).locator(selector).waitFor();
    }
    await editTitle(page, "Carta auditada");
    await title(page).click();
    await page.getByText("Estilos", { exact: true }).click();
    assert.equal(await page.locator(".gjs-clm-tags").count(), 0);
    await page.getByText("Tipografía", { exact: true }).click();
    const color = page.locator(".gjs-sm-property__color input");
    await color.fill("#663399");
    await color.press("Tab");
    await frame(page).locator(".demo-hero h1").evaluate((el) => getComputedStyle(el).color);
    await action(page, "Validar documento").click();
    await page.getByText("Proyecto y documento V1 válidos.", { exact: true }).waitFor();
    await save(page).click();
    await revision(page, 1);
    const first = JSON.parse(await readLocal(page));
    assert.equal(first.normalized.blocks[0].children[0].styles.base.color, "#663399");
    await savedState(page);
    assert.equal(await page.evaluate(() => window.onbeforeunload), null);
    await page.reload();
    await revision(page, 1);
    assert.equal(await title(page).innerText(), "Carta auditada");
    assert.equal(await page.locator("iframe.gjs-frame").count(), 1);

    const peer = await context.newPage();
    await at(peer);
    await revision(peer, 1);
    await openPreview(page).click();
    await revision(page, 1);
    assert.equal(await root(page).locator(".demo-hero h1").innerText(), "Carta auditada");
    assert.equal(await root(page).locator(".demo-hero h1").evaluate((el) => getComputedStyle(el).color), "rgb(102, 51, 153)");
    await root(page).getByRole("link", { name: "Reservar mesa" }).click();
    await page.waitForURL("**/restaurantes/casa-oliva/reservar");
    await page.goBack();
    await returnToEditor(page).click();
    await editTitle(page, "Segunda carta");
    await page.getByText("Cambios sin guardar.", { exact: true }).waitFor();
    page.once("dialog", (dialog) => dialog.dismiss());
    await openPreview(page).click();
    assert.ok(page.url().endsWith(editorPath));
    await save(page).click();
    await revision(page, 2);
    await save(peer).click();
    await alert(peer, "cambió en otra pestaña");
    const secondRaw = await readLocal(page);
    assert.equal(JSON.parse(secondRaw).editable.documentId, first.editable.documentId);

    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException("Cuota simulada", "QuotaExceededError"); };
    });
    await save(page).click();
    await alert(page, "almacenamiento local está lleno");
    assert.equal(await readLocal(page), secondRaw);
    await page.reload();
    await revision(page, 2);
    await frame(page).locator(".builder-menu").click();
    await page.getByText("Ajustes", { exact: true }).click();
    const menuTitle = page.locator(".gjs-trt-trait").filter({ hasText: "Título de sección" }).locator("input");
    await menuTitle.fill("x".repeat(201));
    await menuTitle.press("Tab");
    await save(page).click();
    await alert(page, "menuTitle");
    assert.equal(await readLocal(page), secondRaw);
    page.once("dialog", (dialog) => dialog.accept());
    await page.reload();
    await revision(page, 2);
    await title(page).dblclick();
    await title(page).locator("xpath=self::*[@contenteditable='true']").waitFor();
    // HTMLElement.click preserves the rich-text editor focus and exercises the save guard.
    await save(page).evaluate((button) => button.click());
    await alert(page, "Termina la edición de texto");
    assert.equal(await readLocal(page), secondRaw);
    await frame(page).locator(".demo-hero p").click();
    await page.getByText("Bloques", { exact: true }).click();
    await drag(page, "Separador", frame(page).locator(".demo-container > p"));
    page.once("dialog", (dialog) => dialog.accept());
    await openPreview(page).click();
    await revision(page, 2);
    assert.equal(await root(page).locator(".demo-hero h1").innerText(), "Segunda carta");
    assert.equal(await page.locator("iframe.gjs-frame").count(), 0);
    assert.equal(await page.evaluate(() => window.auditUnloadCount()), initialListeners);
    assert.equal(await page.evaluate(() => window.onbeforeunload), null);

    for (let i = 0; i < 3; i++) {
      await returnToEditor(page).click();
      await save(page).waitFor();
      assert.equal(await page.locator("iframe.gjs-frame").count(), 1);
      await openPreview(page).click();
      await revision(page, 2);
      await root(page).waitFor();
      assert.equal(await page.locator("iframe.gjs-frame").count(), 0);
      assert.equal(await page.evaluate(() => window.auditUnloadCount()), initialListeners);
    }

    await page.evaluate((key) => localStorage.setItem(key, "{json incompleto"), key);
    await page.reload();
    await alert(page, "JSON inválido");
    assert.equal(await root(page).count(), 0);
    await returnToEditor(page).click();
    await alert(page, "JSON inválido");
    assert.equal(await save(page).count(), 0);
    assert.equal(await readLocal(page), "{json incompleto");
    await at(page, "/editor/rest-kumo/preview");
    await page.getByText(/no tiene un restaurante asociado/).waitFor();
  });
}

function metrics(element) {
  const css = (node) => node.ownerDocument.defaultView.getComputedStyle(node);
  return {
    color: css(element.querySelector(".demo-hero h1")).color,
    grid: [".builder-columns--2", ".builder-columns--3", ".builder-gallery"].map((sel) =>
      css(element.querySelector(sel)).gridTemplateColumns.split(" ").length),
  };
}

async function responsive() {
  await withProfile(complex, async (context) => {
    const editor = await context.newPage();
    const preview = await context.newPage();
    await at(editor);
    await revision(editor, 1);
    await at(preview, previewPath);
    await revision(preview, 1);
    const devices = editor.locator(".gjs-devices-c select");
    await devices.selectOption("tablet");
    const waitForWidth = (width) => editor.waitForFunction((w) =>
      document.querySelector("iframe.gjs-frame")?.contentWindow.innerWidth === w, width);
    await waitForWidth(768);
    for (const width of [1184, 769, 768, 600, 481, 480, 376, 375]) {
      await editor.locator("iframe.gjs-frame").evaluate((node, width) => {
        node.parentElement.style.width = width + "px";
      }, width);
      await waitForWidth(width);
      await root(preview).evaluate((el, width) => { el.parentElement.parentElement.style.maxWidth = width + "px"; }, width);
      assert.equal(await root(preview).evaluate((el) => el.getBoundingClientRect().width), width);
      assert.deepEqual(await root(preview).evaluate(metrics), await frame(editor).locator("body").evaluate(metrics), `Ancho ${width}`);
    }
    await devices.selectOption("desktop");
    await waitForWidth(1184);
    await editor.getByText("Bloques", { exact: true }).click();
    const gallery = frame(editor).locator(".builder-gallery");
    const initialImages = await gallery.locator("img").count();
    await drag(editor, "Imagen local", gallery.locator("img").first(), true);
    await gallery.locator("img").nth(initialImages).waitFor();
    await drag(editor, "Encabezado", gallery.locator("img").first(), true);
    await action(editor, "Validar documento").click();
    await editor.getByText("Proyecto y documento V1 válidos.", { exact: true }).waitFor();
    assert.equal(await gallery.locator(":scope > :not(img)").count(), 0);
    await save(editor).click();
    await revision(editor, 2);
    assert.doesNotMatch(await readLocal(editor), /"droppable":"img"/);
  });
  await withProfile(widgets, async (context) => {
    const page = await context.newPage();
    await at(page, previewPath);
    const menu = root(page).locator(".builder-menu-preview ul").first();
    for (const [width, count] of [[1184, 2], [481, 2], [480, 1], [375, 1]]) {
      await root(page).evaluate((el, width) => { el.parentElement.parentElement.style.maxWidth = width + "px"; }, width);
      assert.equal(await menu.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length), count);
    }
  });
}

async function isolation() {
  await withProfile(null, async (context) => {
    const page = await context.newPage();
    const first = structuredClone(complex.normalized);
    const second = structuredClone(complex.normalized);
    for (const [doc, color] of [[first, "red"], [second, "blue"]]) {
      doc.blocks[0].children[0].styles = { base: { color } };
    }
    first.theme.styles = { base: { "margin-top": "-100px", width: "10000px", "background-color": "red" } };
    const display = (document) => createElement(PageRenderer, { document, restaurantId: document.restaurantId, context: null });
    const html = renderToStaticMarkup(createElement("html", { lang: "es-MX" },
      createElement("head", null, createElement("base", { href: origin + "/" })),
      createElement("body", null,
        createElement("main", null,
          createElement("nav", { style: { color: "green" } }, "Navegación"), display(first), display(second)))));
    // Use the blank test document so the app's router never hydrates this independent SSR sample.
    await page.setContent("<!doctype html>" + html);
    const [red, blue] = await page.locator("[data-page-root] .demo-hero h1").evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).color));
    assert.equal(red, "rgb(255, 0, 0)");
    assert.equal(blue, "rgb(0, 0, 255)");
    assert.equal(await page.locator("nav").evaluate((nav) => {
      const box = nav.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === nav && getComputedStyle(nav).color;
    }), "rgb(0, 128, 0)");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
  });
}

async function loadMetrics() {
  const samples = {};
  for (const [name, route] of [["public", "/restaurantes/casa-oliva"], ["preview", previewPath], ["editor", editorPath]]) {
    samples[name] = [];
    for (let i = 0; i < 3; i++) {
      await withProfile(complex, async (context) => {
        const page = await context.newPage();
        const downloaded = [];
        page.on("response", (response) => {
          if (["stylesheet", "script"].includes(response.request().resourceType()) && response.ok()) downloaded.push(response);
        });
        const start = performance.now();
        assert.equal((await at(page, route)).status(), 200);
        if (name === "editor") await save(page).waitFor();
        else if (name === "preview") await root(page).waitFor();
        else await page.getByRole("heading", { name: "Casa Oliva", exact: true }).waitFor();
        const readyMs = Math.round(performance.now() - start);
        await page.waitForLoadState("networkidle");
        const assets = await page.evaluate(() => performance.getEntriesByType("resource")
          .filter(({ name, initiatorType }) => initiatorType === "script" || /\.css(?:\?|$)/.test(name))
          .reduce((total, resource) => total + resource.encodedBodySize, 0));
        let grapeFiles = 0;
        for (const response of downloaded) {
          if (/gjs-editor-cont|\.gjs-pn-btn|node_modules[\/]grapesjs[\/]/.test(await response.text())) grapeFiles++;
        }
        if (name === "editor") assert.ok(grapeFiles > 0);
        else assert.equal(grapeFiles, 0);
        samples[name].push({ readyMs, assets, grapeFiles });
      });
    }
  }
  return samples;
}

try {
  console.log(JSON.stringify({ origin, chrome: browser.version(), viewport, load: await loadMetrics() }));
  await regression();
  console.log("Regresión de edición, recuperación, cuotas, conflicto y desmontaje completada.");
  await responsive();
  await isolation();
  console.log("Diseño responsivo, galería V1 y aislamiento simultáneo comprobados.");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
