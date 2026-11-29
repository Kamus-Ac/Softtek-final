import { readPageDraft, type ValidateDraftContent } from "../schemas/page-draft";
import { PageDocumentError, readId } from "../schemas/page-values";
import { PageDraftError, pageDraftStorageVersion, type PageDraftV1 } from "../types/page-draft";
import type { PageDraftRepository } from "./page-draft-repository";

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): DraftStorage {
  if (typeof window === "undefined") throw new PageDraftError("unavailable", "El almacenamiento local requiere un navegador.");
  return window.localStorage;
}

function storageError(error: unknown, fallback: PageDraftError): PageDraftError {
  if (error instanceof PageDraftError) return error;
  if (error instanceof Error && error.name === "SecurityError") {
    return new PageDraftError("unavailable", "El navegador bloqueó el acceso al almacenamiento local.");
  }
  if (error instanceof Error && error.name === "QuotaExceededError") {
    return new PageDraftError("quota", "El almacenamiento local está lleno o el navegador impide guardar en él.");
  }
  return fallback;
}

function invalidDraft(error: unknown): PageDraftError {
  if (error instanceof PageDraftError) return error;
  if (error instanceof PageDocumentError) return new PageDraftError("invalid", error.message);
  throw error;
}

function keyFor(restaurantId: string) {
  try {
    return `softtek.publica.page-draft:${readId(restaurantId, "restaurantId")}`;
  } catch (error) {
    throw invalidDraft(error);
  }
}

export function createLocalPageDraftRepository(
  validateContent: ValidateDraftContent,
  getStorage: () => DraftStorage = browserStorage,
): PageDraftRepository {
  function storage() {
    try {
      return getStorage();
    } catch (error) {
      throw storageError(error, new PageDraftError("unavailable", "El almacenamiento local no está disponible."));
    }
  }

  function read(store: DraftStorage, key: string) {
    try {
      return store.getItem(key);
    } catch (error) {
      throw storageError(error, new PageDraftError("read", "No se pudo leer el borrador local."));
    }
  }

  function checkCurrent(store: DraftStorage, key: string, expected: string | null) {
    const current = read(store, key);
    if (current !== expected) {
      throw new PageDraftError("conflict", "El borrador cambió en otra pestaña. Recarga el editor para recuperar la versión más reciente.");
    }
  }

  return {
    async get(restaurantId) {
      const key = keyFor(restaurantId);
      const token = read(storage(), key);
      if (token === null) return { kind: "missing", token };
      try {
        return { kind: "found", token, draft: readPageDraft(token, restaurantId, validateContent) };
      } catch (error) {
        return { kind: "invalid", token, error: invalidDraft(error) };
      }
    },
    async save(restaurantId, input, expectedToken) {
      const key = keyFor(restaurantId);
      try {
        const { editable, normalized } = validateContent(input, restaurantId);
        const previous = expectedToken === null ? null : readPageDraft(expectedToken, restaurantId, validateContent);
        if (previous && previous.editable.documentId !== editable.documentId) {
          throw new PageDraftError("invalid", "draft.editable.documentId: el diseño no corresponde al borrador abierto.");
        }
        const revision = (previous?.revision ?? 0) + 1;
        if (!Number.isSafeInteger(revision)) throw new PageDraftError("invalid", "draft.revision: se alcanzó el límite de revisiones.");
        const now = new Date().toISOString();
        const draft: PageDraftV1 = {
          storageVersion: pageDraftStorageVersion, revision, createdAt: previous?.createdAt ?? now,
          updatedAt: previous && previous.updatedAt > now ? previous.updatedAt : now,
          editable, normalized,
        };
        const token = JSON.stringify(draft);
        const store = storage();
        checkCurrent(store, key, expectedToken);
        try {
          store.setItem(key, token);
        } catch (error) {
          throw storageError(error, new PageDraftError("write", "No se pudo escribir el borrador local."));
        }
        return { kind: "found", token, draft };
      } catch (error) {
        throw invalidDraft(error);
      }
    },
    async remove(restaurantId, expectedToken) {
      const key = keyFor(restaurantId);
      const store = storage();
      checkCurrent(store, key, expectedToken);
      try {
        store.removeItem(key);
      } catch (error) {
        throw storageError(error, new PageDraftError("write", "No se pudo eliminar el borrador local."));
      }
    },
  };
}
