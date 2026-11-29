import { demoPresetRules } from "../theme/demo-preset-rules";
import { editableMenuDefaults, type MenuWidgetOptions } from "../types/menu-widget";
import { PageDraftError, pageDraftStorageVersion, type PageDraftContent, type PageDraftV1 } from "../types/page-draft";
import { pageSchemaVersion } from "../types/page-document";
import { validatePageDocument } from "./page-document";
import { allowKeys, checkJson, pageLimits, readId, readRecord, requirePageValue } from "./page-values";
import { convertEditableProject } from "./project-conversion";

export type ValidateDraftContent = (input: unknown, restaurantId: string) => PageDraftContent;

export function createDraftContentValidator(
  presetRules: readonly unknown[], menuDefaults: MenuWidgetOptions,
): ValidateDraftContent {
  return (input, restaurantId) => {
    checkJson(input, "draft.editable");
    const record = readRecord(input, "draft.editable");
    allowKeys(record, ["formatVersion", "editor", "editorVersion", "documentId", "restaurantId", "project"], "draft.editable");
    if (record.formatVersion !== 1 || record.editor !== "grapesjs" || record.editorVersion !== "0.23.9") {
      throw new PageDraftError("unsupported", "draft.editable: versión del proyecto editable o de GrapesJS no admitida.");
    }
    requirePageValue(record.restaurantId === restaurantId, "draft.editable.restaurantId", "El borrador pertenece a otro restaurante.");
    const identity = { documentId: readId(record.documentId, "draft.editable.documentId"), restaurantId };
    const project = readRecord(record.project, "project");
    const normalized = convertEditableProject(project, identity, presetRules, menuDefaults);
    return {
      editable: { formatVersion: 1, editor: "grapesjs", editorVersion: "0.23.9", ...identity, project },
      normalized,
    };
  };
}

export const validateDemoDraftContent = createDraftContentValidator(demoPresetRules, editableMenuDefaults);

function readTimestamp(value: unknown, path: string) {
  requirePageValue(typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value, path, "Fecha UTC no válida.");
  return value;
}

function comparableJson(value: unknown) {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : item);
}

export function readPageDraft(raw: string, restaurantId: string, validateContent: ValidateDraftContent): PageDraftV1 {
  const maxBytes = 2 * pageLimits.bytes + 1024;
  requirePageValue(raw.length <= maxBytes && new TextEncoder().encode(raw).length <= maxBytes,
    "draft", "El registro supera el límite de tamaño.");
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    throw new PageDraftError("invalid", "El borrador contiene JSON inválido.");
  }
  const record = readRecord(input, "draft");
  if (record.storageVersion !== pageDraftStorageVersion) {
    throw new PageDraftError("unsupported", "draft.storageVersion: versión de almacenamiento no admitida.");
  }
  allowKeys(record, ["storageVersion", "revision", "createdAt", "updatedAt", "editable", "normalized"], "draft");
  const { revision } = record;
  requirePageValue(typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0,
    "draft.revision", "Número de revisión no válido.");
  const createdAt = readTimestamp(record.createdAt, "draft.createdAt");
  const updatedAt = readTimestamp(record.updatedAt, "draft.updatedAt");
  requirePageValue(updatedAt >= createdAt, "draft.updatedAt", "La actualización es anterior a la creación.");

  const { editable, normalized } = validateContent(record.editable, restaurantId);
  const stored = readRecord(record.normalized, "draft.normalized");
  if (stored.schemaVersion !== pageSchemaVersion) {
    throw new PageDraftError("unsupported", "draft.normalized.schemaVersion: versión de documento no admitida.");
  }
  const storedDocument = validatePageDocument(stored, restaurantId);
  requirePageValue(comparableJson(storedDocument) === comparableJson(normalized), "draft.normalized",
    "El documento guardado no coincide con el proyecto editable.");
  return { storageVersion: pageDraftStorageVersion, revision, createdAt, updatedAt, editable, normalized };
}
