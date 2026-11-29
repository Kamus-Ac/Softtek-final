import type { PageDocumentIdentity, PageDocumentV1 } from "./page-document";

export const pageDraftStorageVersion = 1;

export interface EditablePageProjectV1 extends PageDocumentIdentity {
  formatVersion: 1;
  editor: "grapesjs";
  editorVersion: "0.23.9";
  project: Record<string, unknown>;
}

export interface PageDraftV1 {
  storageVersion: typeof pageDraftStorageVersion;
  revision: number;
  createdAt: string;
  updatedAt: string;
  editable: EditablePageProjectV1;
  normalized: PageDocumentV1;
}

export type PageDraftContent = Pick<PageDraftV1, "editable" | "normalized">;

type PageDraftErrorCode = "invalid" | "unsupported" | "unavailable" | "read" | "write" | "quota" | "conflict";

export class PageDraftError extends Error {
  readonly code: PageDraftErrorCode;

  constructor(code: PageDraftErrorCode, message: string) {
    super(message);
    this.name = "PageDraftError";
    this.code = code;
  }
}
