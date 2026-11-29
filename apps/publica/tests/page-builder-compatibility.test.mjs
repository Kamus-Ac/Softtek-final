import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import "./helpers/page-renderer-loader.mjs";

const { PageRenderer } = await import("../src/features/page-builder/renderer/PageRenderer.tsx");
const { validateDemoDraftContent } = await import("../src/features/page-builder/schemas/page-draft.ts");
const { createLocalPageDraftRepository } = await import("../src/features/page-builder/services/local-page-draft-repository.ts");
const restaurantId = "rest-casa-oliva";
const readFixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/page-builder/${name}.json`, import.meta.url), "utf8"));
const flatten = (blocks) => blocks.flatMap((block) => [block, ...flatten(block.children ?? [])]);

for (const name of ["basico", "complejo", "widgets"]) {
  test(`lee, convierte, recupera y renderiza el fixture ${name} íntegro`, async () => {
    const fixture = readFixture(name);
    const { editable, normalized } = validateDemoDraftContent(fixture.editable, restaurantId);
    assert.deepEqual(editable, fixture.editable);
    assert.deepEqual(normalized, fixture.normalized);
    const token = JSON.stringify(fixture);
    const storage = { getItem: () => token };
    const repository = createLocalPageDraftRepository(validateDemoDraftContent, () => storage);
    const saved = await repository.get(restaurantId);
    assert.equal(saved.kind, "found");
    assert.deepEqual(saved.draft, fixture);
    assert.doesNotMatch(token, /priceLabel|openingHours|websiteUrl|partySize|categories/);

    const html = renderToStaticMarkup(createElement(PageRenderer, { document: normalized, restaurantId, context: null }));
    const renderedIds = [...html.split("</style>")[1].matchAll(/data-page-block="([^"]+)"/g)].map((match) => match[1]);
    const blocks = flatten(fixture.normalized.blocks);
    assert.deepEqual(renderedIds, blocks.map(({ id }) => id));
    if (name === "complejo") {
      const heading = blocks.find(({ type }) => type === "heading");
      assert.equal(heading.styles.mobile.color, "#235432");
      assert.equal(heading.styles.tablet.color, "#345678");
      assert.equal(heading.styles.base.color, "#734123");
      assert.match(html, /<strong>Menú &amp; compañía<\/strong>/);
      assert.deepEqual(blocks.filter(({ type }) => type === "columns").map(({ count }) => count).sort(), [2, 3]);
    }
    if (name === "widgets") {
      assert.equal(blocks.filter(({ type }) => type.startsWith("restaurant-")).length, 6);
      assert.match(html, /data-layout="grid"><h2>Carta editorial<\/h2>/);
      assert.match(html, /data-alignment="right"/);
    }
  });
}

test("acepta galerías anteriores y rechaza reglas de arrastre procedentes del borrador", () => {
  const { editable, normalized } = readFixture("complejo");
  const root = editable.project.pages[0].frames[0].component;
  const gallery = flatten(root.components.map(function adapt(node) {
    return { node, ...(node.components && { children: node.components.map(adapt) }) };
  })).find(({ node }) => node.classes?.includes("builder-gallery")).node;
  assert.equal(gallery.droppable, undefined);
  assert.deepEqual(validateDemoDraftContent(editable, restaurantId).normalized, normalized);
  gallery.droppable = "img";
  assert.throws(() => validateDemoDraftContent(editable, restaurantId), /\.droppable/);
});

test("rechaza estructuras internas ajenas al contrato y arreglos con prototipos personalizados", () => {
  const { editable } = readFixture("basico");
  const items = editable.project.pages[0].frames[0].component.components;
  Object.setPrototypeOf(items, Object.create(Array.prototype));
  assert.throws(() => validateDemoDraftContent(editable, restaurantId), /arreglo JSON simple/);
  for (const [location, property] of [
    ["frame", "script"], ["page", "attributes"], ["root", "script"],
  ]) {
    const draft = readFixture("basico").editable;
    const page = draft.project.pages[0];
    const frame = page.frames[0];
    const target = { page, frame, root: frame.component }[location];
    target[property] = "campo ajeno al contrato";
    assert.throws(() => validateDemoDraftContent(draft, restaurantId), /Propiedad no admitida/);
  }
});

test("los módulos del constructor son acíclicos y las fronteras cliente y puras excluyen servicios privados", () => {
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  const builder = resolve(src, "features", "page-builder");
  const files = readdirSync(builder, { recursive: true }).filter((name) => /(?<!\.d)\.tsx?$/.test(name));
  const visited = new Set();
  const edges = new Map();
  function imports(file) {
    if (!edges.has(file)) {
      const source = readFileSync(file, "utf8");
      const specs = ts.preProcessFile(source, true, true).importedFiles.map(({ fileName }) => fileName);
      edges.set(file, specs.map((spec) => {
        const local = spec.startsWith("@/") ? resolve(src, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(file), spec) : null;
        if (!local) return spec;
        return [local + ".ts", local + ".tsx"].find(existsSync) ?? spec;
      }));
    }
    return edges.get(file);
  }
  function checkCycles(file, ancestors = []) {
    assert.ok(!ancestors.includes(file), [...ancestors, file].join(" → "));
    if (visited.has(file)) return;
    visited.add(file);
    for (const dep of imports(file).filter((path) => path.startsWith(src))) checkCycles(dep, [...ancestors, file]);
  }
  function checkBoundary(file, forbidden, seen = new Set()) {
    if (seen.has(file)) return;
    seen.add(file);
    for (const dep of imports(file)) {
      const label = (dep.startsWith(src) ? relative(src, dep) : dep).replaceAll("\\", "/");
      assert.doesNotMatch(label, forbidden, relative(builder, file));
      if (dep.startsWith(src)) checkBoundary(dep, forbidden, seen);
    }
  }
  for (const file of files) checkCycles(resolve(builder, file));
  for (const name of ["editor/components/GrapesEditor.tsx", "preview/RestaurantPreviewContent.tsx"]) {
    checkBoundary(resolve(builder, name), /^(?:mocks\/|server-only$)/);
  }
  for (const name of ["renderer/PageRenderer.tsx", "schemas/page-draft.ts", "schemas/project-conversion.ts"]) {
    checkBoundary(resolve(builder, name), /^(?:grapesjs(?:\/|$)|mocks\/|server-only$)|page-builder\/(?:editor|hooks|preview)\//);
  }
});
