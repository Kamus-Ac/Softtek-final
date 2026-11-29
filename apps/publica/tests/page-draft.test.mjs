import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url).href, context);
    }
    const mapped = context.parentURL?.endsWith(".ts") && specifier.startsWith(".") && !extname(specifier)
      ? specifier + ".ts" : specifier;
    return nextResolve(mapped, context);
  },
});

const { createLocalPageDraftRepository } = await import("../src/features/page-builder/services/local-page-draft-repository.ts");
const { createDraftContentValidator } = await import("../src/features/page-builder/schemas/page-draft.ts");
const { editableMenuDefaults } = await import("../src/features/page-builder/types/menu-widget.ts");
const { restaurantWidgets, restaurantWidgetClass } = await import("../src/features/page-builder/types/restaurant-widgets.ts");

const owner = "rest-casa-oliva";
const otherOwner = "rest-kumo";
const key = `softtek.publica.page-draft:${owner}`;
const preset = [{ selectors: ["builder-container"], style: { padding: "1rem" } }];
const validateContent = createDraftContentValidator(preset, editableMenuDefaults);

function editable(restaurantId = owner, documentId = "page-uno") {
  return {
    formatVersion: 1, editor: "grapesjs", editorVersion: "0.23.9", restaurantId, documentId,
    project: {
      assets: [], symbols: [], dataSources: [], styles: [...preset, {
        selectors: ["#welcome"], style: { color: "#123456" }, mediaText: "(max-width: 375px)", atRuleType: "media",
      }],
      pages: [{ id: "page", frames: [{ id: "frame", component: {
        type: "wrapper", head: { type: "head" }, docEl: { tagName: "html" },
        components: [{
          pageBlockId: "welcome", type: "text", tagName: "p", attributes: { id: "welcome" },
          components: [{ type: "textnode", content: "Bienvenidos" }],
        }, {
          pageBlockId: "menu", type: "restaurant-menu", classes: ["builder-menu"], menuLayout: "grid",
        }, ...Object.keys(restaurantWidgets).map((type) => ({
          pageBlockId: type, type, classes: [restaurantWidgetClass],
        }))],
      } }] }],
    },
  };
}

function setup() {
  const records = new Map();
  const storage = {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key),
  };
  const open = () => createLocalPageDraftRepository(validateContent, () => storage);
  return { records, storage, open, repository: open() };
}

const withCode = (code, pattern = /./) => (error) => error.code === code && pattern.test(error.message);

test("guarda ambas representaciones en un registro y recupera diseño, tema e identidad", async () => {
  const { records, open, repository } = setup();
  assert.deepEqual(await repository.get(owner), { kind: "missing", token: null });
  const input = editable();
  const saved = await repository.save(owner, input, null);
  assert.equal(saved.draft.storageVersion, 1);
  assert.equal(saved.draft.revision, 1);
  assert.equal(saved.draft.createdAt, saved.draft.updatedAt);
  assert.equal(records.size, 1);
  assert.equal(records.get(key), saved.token);
  assert.deepEqual(saved.draft.editable, input);
  assert.deepEqual(await open().get(owner), saved);
  const { normalized } = saved.draft;
  assert.equal(normalized.documentId, input.documentId);
  assert.equal(normalized.restaurantId, owner);
  assert.equal(normalized.theme.preset, "restaurant-demo-v1");
  assert.deepEqual(normalized.blocks[0].styles, { mobile: { color: "#123456" } });
  assert.equal(normalized.blocks[1].options.menuLayout, "grid");
  assert.equal(normalized.blocks[1].options.menuTitle, "");
  assert.doesNotMatch(saved.token, /categories|priceLabel|isAvailable|openingHours|address|email|partySize|slots|\/restaurantes\//);
});

test("conserva identidad y creación al incrementar la revisión", async () => {
  const { repository, open } = setup();
  const first = await repository.save(owner, editable(), null);
  const input = editable();
  input.project.pages[0].frames[0].component.components[0].components[0].content = "Hasta pronto";
  const second = await open().save(owner, input, first.token);
  assert.equal(second.draft.revision, 2);
  assert.equal(second.draft.createdAt, first.draft.createdAt);
  assert.ok(second.draft.updatedAt >= first.draft.updatedAt);
  assert.equal(second.draft.normalized.blocks[0].content[0].value, "Hasta pronto");
  await assert.rejects(repository.save(owner, editable(owner, "otro-documento"), second.token), withCode("invalid", /documentId/));
  assert.deepEqual(await repository.get(owner), second);
});

test("aísla las claves y valida ambas identidades de restaurante", async () => {
  const { records, repository } = setup();
  const first = await repository.save(owner, editable(), null);
  assert.deepEqual(await repository.get(otherOwner), { kind: "missing", token: null });
  await assert.rejects(repository.save(otherOwner, editable(), null), withCode("invalid", /restaurantId/));
  const other = await repository.save(otherOwner, editable(otherOwner, "page-dos"), null);
  assert.deepEqual(await repository.get(owner), first);
  assert.deepEqual(await repository.get(otherOwner), other);
  records.set(`softtek.publica.page-draft:${otherOwner}`, first.token);
  const incompatible = await repository.get(otherOwner);
  assert.equal(incompatible.kind, "invalid");
  assert.match(incompatible.error.message, /restaurantId/);
  const wrongNormalized = structuredClone(first.draft);
  wrongNormalized.normalized.restaurantId = otherOwner;
  records.set(key, JSON.stringify(wrongNormalized));
  assert.equal((await repository.get(owner)).kind, "invalid");
});

test("rechaza cambios no serializables o ejecutables y conserva el borrador válido", async () => {
  const { repository } = setup();
  const first = await repository.save(owner, editable(), null);
  const bad = editable();
  bad.project.pages[0].frames[0].component.components[0].script = "acción no admitida";
  await assert.rejects(repository.save(owner, bad, first.token), withCode("invalid", /components\[0\]\.script/));
  const getter = Object.defineProperty(editable(), "project", {
    enumerable: true,
    get() { assert.fail("La validación debe rechazar el getter sin invocarlo"); },
  });
  await assert.rejects(repository.save(owner, getter, first.token), withCode("invalid", /Propiedad JSON/));
  assert.deepEqual(await repository.get(owner), first);
});

test("conserva JSON corrupto hasta una eliminación explícita y compatible", async () => {
  const { records, repository } = setup();
  records.set(key, "{mal");
  const result = await repository.get(owner);
  assert.equal(result.kind, "invalid");
  assert.equal(result.error.code, "invalid");
  assert.match(result.error.message, /JSON inválido/);
  await assert.rejects(repository.save(owner, editable(), null), withCode("conflict"));
  await assert.rejects(repository.save(owner, editable(), result.token), withCode("invalid"));
  await assert.rejects(repository.remove(owner, "{viejo"), withCode("conflict"));
  assert.equal(records.get(key), "{mal");
  await repository.remove(owner, result.token);
  assert.equal((await repository.get(owner)).kind, "missing");
  assert.equal((await repository.save(owner, editable(), null)).draft.revision, 1);
});

test("informa las cuatro versiones y metadatos no admitidos sin tocar el registro", async () => {
  const { records, repository } = setup();
  const { draft } = await repository.save(owner, editable(), null);
  for (const [part, field, value] of [
    [null, "storageVersion", 2], ["editable", "formatVersion", 2],
    ["editable", "editorVersion", "1.0.0"], ["normalized", "schemaVersion", 2],
    [null, "createdAt", "2026-02-31T12:00:00.000Z"], [null, "revision", -1],
  ]) {
    const record = structuredClone(draft);
    (part ? record[part] : record)[field] = value;
    const raw = JSON.stringify(record);
    records.set(key, raw);
    const result = await repository.get(owner);
    assert.equal(result.kind, "invalid");
    assert.equal(result.error.code, /Version/.test(field) ? "unsupported" : "invalid");
    assert.equal(records.get(key), raw);
  }
});

test("rederiva el normalizado y rechaza representaciones válidas pero distintas", async () => {
  const { records, repository } = setup();
  const { draft } = await repository.save(owner, editable(), null);
  const { blocks, ...rest } = draft.normalized;
  records.set(key, JSON.stringify({ ...draft, normalized: { blocks, ...rest } }));
  assert.equal((await repository.get(owner)).kind, "found");
  for (const update of [
    (record) => { record.normalized.documentId = "page-distinta"; },
    (record) => { record.normalized.blocks[1].options.menuLayout = "list"; },
  ]) {
    const record = structuredClone(draft);
    update(record);
    records.set(key, JSON.stringify(record));
    const result = await repository.get(owner);
    assert.equal(result.kind, "invalid");
    assert.match(result.error.message, /no coincide/);
  }
});

test("protege la revisión más reciente frente a pestañas con lecturas obsoletas", async () => {
  const { repository, open } = setup();
  const first = await repository.save(owner, editable(), null);
  const peer = await open().get(owner);
  const second = await repository.save(owner, editable(), first.token);
  await assert.rejects(open().save(owner, editable(), peer.token), withCode("conflict"));
  await assert.rejects(open().remove(owner, peer.token), withCode("conflict"));
  assert.deepEqual(await repository.get(owner), second);
});

test("informa almacenamiento deshabilitado, errores de lectura, escritura y cuota", async () => {
  const { storage, repository } = setup();
  await assert.rejects(createLocalPageDraftRepository(validateContent).get(owner), withCode("unavailable"));
  const disabled = createLocalPageDraftRepository(validateContent, () => { throw new DOMException("", "SecurityError"); });
  await assert.rejects(disabled.get(owner), withCode("unavailable"));
  const first = await repository.save(owner, editable(), null);
  const { getItem, setItem, removeItem } = storage;
  storage.getItem = () => { throw new Error("lectura"); };
  await assert.rejects(repository.get(owner), withCode("read"));
  await assert.rejects(repository.save(owner, editable(), first.token), withCode("read"));
  storage.getItem = getItem;
  storage.setItem = () => { throw new Error("escritura"); };
  await assert.rejects(repository.save(owner, editable(), first.token), withCode("write"));
  storage.setItem = () => { throw new DOMException("", "QuotaExceededError"); };
  await assert.rejects(repository.save(owner, editable(), first.token), withCode("quota"));
  storage.removeItem = () => { throw new Error("eliminación"); };
  await assert.rejects(repository.remove(owner, first.token), withCode("write"));
  assert.deepEqual(await repository.get(owner), first);
  Object.assign(storage, { setItem, removeItem });
  assert.equal((await repository.save(owner, editable(), first.token)).draft.revision, 2);
});
