import { validatePageDocument } from "../schemas/page-document";
import { allowKeys, PageDocumentError, readRecord, requirePageValue } from "../schemas/page-values";
import type { PageDocumentV1 } from "../types/page-document";

export interface PublishedPage {
  revision: number;
  document: PageDocumentV1;
}

export interface PublishedPageService {
  /** Resolves by the ID obtained from the restaurant service. An absent publication returns null. */
  getByRestaurantId(restaurantId: string): Promise<PublishedPage | null>;
}

export type PublishedPageResolution = { status: "absent" } | { status: "invalid"; error: PageDocumentError }
  | { status: "published"; publication: PublishedPage };

export async function resolvePublishedPage(service: PublishedPageService, restaurantId: string): Promise<PublishedPageResolution> {
  const input: unknown = await service.getByRestaurantId(restaurantId);
  if (input === null) return { status: "absent" };

  try {
    const record = readRecord(input, "publication");
    const fields = Object.getOwnPropertyDescriptors(record);
    allowKeys(fields, ["revision", "document"], "publication");
    requirePageValue(Object.getOwnPropertySymbols(record).length === 0,
      "publication", "Los símbolos no son JSON.");
    for (const path of ["revision", "document"] as const) {
      const field = fields[path];
      requirePageValue(field?.enumerable && "value" in field, `publication.${path}`, "Se esperaba un campo JSON.");
    }
    const revision: unknown = fields.revision.value;
    requirePageValue(typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0,
      "publication.revision", "Se esperaba una revisión positiva.");
    const document = validatePageDocument(fields.document.value, restaurantId);
    return { status: "published", publication: { revision, document } };
  } catch (error) {
    if (!(error instanceof PageDocumentError)) throw error;
    return { status: "invalid", error };
  }
}
