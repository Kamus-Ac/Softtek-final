import type { EditablePageProjectV1 } from "../editor/document/editable-page-project";
import type { PageDraftError, PageDraftV1 } from "../types/page-draft";

export interface StoredPageDraft {
  kind: "found";
  draft: PageDraftV1;
  token: string;
}

export type PageDraftRead =
  | { kind: "missing"; token: null }
  | StoredPageDraft
  | { kind: "invalid"; token: string; error: PageDraftError };

export interface PageDraftRepository {
  get(restaurantId: string): Promise<PageDraftRead>;
  // The token identifies the exact record read by this session. Null expects an empty slot.
  save(restaurantId: string, editable: EditablePageProjectV1, expectedToken: string | null): Promise<StoredPageDraft>;
  remove(restaurantId: string, expectedToken: string): Promise<void>;
}
