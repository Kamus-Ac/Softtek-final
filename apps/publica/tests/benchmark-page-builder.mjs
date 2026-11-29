import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./helpers/page-renderer-loader.mjs";

const { PageRenderer } = await import("../src/features/page-builder/renderer/PageRenderer.tsx");
const { validateDemoDraftContent } = await import("../src/features/page-builder/schemas/page-draft.ts");
const { createLocalPageDraftRepository } = await import("../src/features/page-builder/services/local-page-draft-repository.ts");
const { demoPresetRules } = await import("../src/features/page-builder/theme/demo-preset-rules.ts");
const fixture = JSON.parse(readFileSync(new URL("./fixtures/page-builder/complejo.json", import.meta.url), "utf8"));
const restaurantId = fixture.editable.restaurantId;

async function sample(fn) {
  for (let i = 0; i < 10; i++) await fn();
  const samples = [];
  for (let i = 0; i < 40; i++) {
    const start = performance.now();
    await fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return { p50: +samples[19].toFixed(2), p95: +samples[37].toFixed(2) };
}

async function measure(editable) {
  const { normalized } = validateDemoDraftContent(editable, restaurantId);
  let raw = null;
  const repository = createLocalPageDraftRepository(validateDemoDraftContent, () => ({
    getItem: () => raw,
    setItem: (_key, value) => { raw = value; },
  }));
  let token = (await repository.save(restaurantId, editable, null)).token;
  return {
    editableBytes: Buffer.byteLength(JSON.stringify(editable)),
    normalizedBytes: Buffer.byteLength(JSON.stringify(normalized)),
    validateAndConvertMs: await sample(() => validateDemoDraftContent(editable, restaurantId)),
    updateSavedDraftMs: await sample(async () => { token = (await repository.save(restaurantId, editable, token)).token; }),
    readSavedDraftMs: await sample(() => repository.get(restaurantId)),
    renderServerMs: await sample(() => renderToStaticMarkup(
      createElement(PageRenderer, { document: normalized, restaurantId, context: null }),
    )),
  };
}

const nearLimit = structuredClone(fixture.editable);
nearLimit.project.styles.length = demoPresetRules.length;
nearLimit.project.pages[0].frames[0].component.components = Array.from({ length: 200 }, (_, i) => ({
  type: "text", tagName: "p", pageBlockId: `stress-${i}`,
  components: [{ type: "textnode", content: "a".repeat(1140) }],
}));

console.log(JSON.stringify({
  node: process.version,
  platform: process.platform,
  complex: await measure(fixture.editable),
  closeToLimit: await measure(nearLimit),
}, null, 2));
