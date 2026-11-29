import { useEffect, useRef, useState } from "react";
import type { Editor } from "grapesjs";
import { createGrapesEditorConfig } from "../editor/config/grapes-editor-config";
import { createPageId } from "../editor/document/block-identity";
import { createProjectDiagnostic, readEditableProject } from "../editor/document/editable-page-project";
import { createDraftContentValidator } from "../schemas/page-draft";
import { createLocalPageDraftRepository } from "../services/local-page-draft-repository";
import { editableMenuDefaults } from "../types/menu-widget";
import type { PageDraftV1 } from "../types/page-draft";
import type { EditorRestaurantContext } from "../types/restaurant-widgets";

interface WorkspaceView {
  phase: "loading-editor" | "loading-draft" | "recovery-error" | "ready" | "editor-error";
  dirty: boolean;
  blocked: boolean;
  canRemove: boolean;
  pending: "saving" | "removing" | null;
  saved: Pick<PageDraftV1, "revision" | "updatedAt"> | null;
  error: string;
}

interface WorkspaceActions {
  save(): Promise<void>;
  openDemo(): void;
  remove(): Promise<void>;
  diagnostic: ReturnType<typeof createProjectDiagnostic> | null;
}

const initialView: WorkspaceView = {
  phase: "loading-editor", dirty: false, blocked: false, canRemove: false, pending: null, saved: null, error: "",
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function useGrapesWorkspace(context: EditorRestaurantContext | null) {
  const containerRef = useRef<HTMLDivElement>(null);
  const actions = useRef<WorkspaceActions | null>(null);
  const [view, setView] = useState(initialView);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let active = true;
    let editor: Editor | undefined;
    let stopTracking: (() => void) | undefined;
    let current = initialView;

    function publish(patch: Partial<WorkspaceView>) {
      if (!active) return;
      current = { ...current, ...patch };
      setView(current);
    }

    async function recover(instance: Editor) {
      if (!context) {
        publish({ phase: "ready" });
        return;
      }
      publish({ phase: "loading-draft" });
      const { restaurantId } = context;
      const identity = { restaurantId, documentId: createPageId("page") };
      const demo = instance.getProjectData();
      const presetRules = structuredClone(demo.styles);
      const repository = createLocalPageDraftRepository(createDraftContentValidator(presetRules, editableMenuDefaults));
      let token: string | null = null;
      let restoreAttempted = false;
      let baseline = "";
      let textInput = false;
      let refreshTimer: ReturnType<typeof setTimeout> | undefined;

      function warnBeforeUnload(event: BeforeUnloadEvent) {
        event.preventDefault();
        event.returnValue = "";
      }

      function refreshDirty() {
        if (!active || current.phase !== "ready") return;
        if (!instance.getEditing()) textInput = false;
        const dirty = textInput || JSON.stringify(instance.getProjectData()) !== baseline;
        if (dirty === current.dirty) return;
        if (dirty) window.addEventListener("beforeunload", warnBeforeUnload);
        else window.removeEventListener("beforeunload", warnBeforeUnload);
        publish({ dirty });
      }

      function markTextInput() {
        textInput = true;
        refreshDirty();
      }

      function refreshAfterText() {
        // GrapesJS synchronizes the rich text model after emitting rte:disable.
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refreshDirty, 0);
      }

      const session: WorkspaceActions = {
        diagnostic: null,
        async save() {
          if (current.phase !== "ready" || current.pending || current.blocked) return;
          try {
            const editable = readEditableProject(instance, identity);
            const snapshot = JSON.stringify(editable.project);
            publish({ pending: "saving", error: "" });
            const { token: nextToken, draft } = await repository.save(restaurantId, editable, token);
            if (!active) return;
            token = nextToken;
            baseline = snapshot;
            publish({ saved: { revision: draft.revision, updatedAt: draft.updatedAt } });
            refreshDirty();
          } catch (error) {
            publish({ error: errorMessage(error, "No se pudo guardar el borrador.") });
            refreshDirty();
          } finally {
            publish({ pending: null });
          }
        },
        openDemo() {
          if (current.phase !== "recovery-error") return;
          try {
            if (restoreAttempted) loadProject(demo);
            ready();
          } catch {
            publish({ phase: "editor-error", error: "No se pudo abrir el diseño inicial. Recarga la página." });
          }
        },
        async remove() {
          if (current.phase !== "ready" || !current.canRemove || token === null || current.pending) return;
          if (!window.confirm("¿Eliminar el borrador local anterior? Esta acción es definitiva.")) return;
          publish({ pending: "removing" });
          try {
            await repository.remove(restaurantId, token);
            token = null;
            publish({ blocked: false, canRemove: false, error: "" });
          } catch (error) {
            publish({ error: errorMessage(error, "No se pudo eliminar el borrador.") });
          } finally {
            publish({ pending: null });
          }
        },
      };
      actions.current = session;

      function loadProject(project: typeof demo) {
        instance.loadProjectData(structuredClone(project));
        instance.UndoManager.clear();
        instance.clearDirtyCount();
      }

      function ready() {
        baseline = JSON.stringify(instance.getProjectData());
        session.diagnostic = createProjectDiagnostic(instance, identity, editableMenuDefaults, presetRules);
        instance.on("update", refreshDirty);
        instance.on("component:input", markTextInput);
        instance.on("rte:disable", refreshAfterText);
        stopTracking = () => {
          clearTimeout(refreshTimer);
          instance.off("update", refreshDirty);
          instance.off("component:input", markTextInput);
          instance.off("rte:disable", refreshAfterText);
          window.removeEventListener("beforeunload", warnBeforeUnload);
        };
        publish({ phase: "ready" });
      }

      try {
        const result = await repository.get(restaurantId);
        if (!active) return;
        token = result.token;
        if (result.kind === "invalid") throw result.error;
        if (result.kind === "found") {
          restoreAttempted = true;
          loadProject(result.draft.editable.project);
          identity.documentId = result.draft.editable.documentId;
          const { revision, updatedAt } = result.draft;
          publish({ saved: { revision, updatedAt } });
        }
        ready();
      } catch (error) {
        publish({
          phase: "recovery-error", blocked: true, canRemove: token !== null,
          error: errorMessage(error, "No se pudo recuperar el borrador."),
        });
      }
    }

    async function initializeEditor(mount: HTMLDivElement) {
      try {
        const { default: grapesjs } = await import("grapesjs");
        if (!active) return;
        const instance = grapesjs.init(createGrapesEditorConfig(mount, context));
        editor = instance;
        instance.once("load", () => {
          if (!active) return;
          void recover(instance).catch((error: unknown) => {
            publish({ phase: "editor-error", error: errorMessage(error, "No se pudo cargar el editor.") });
          });
        });
      } catch (error) {
        publish({ phase: "editor-error", error: errorMessage(error, "No se pudo cargar el editor.") });
      }
    }

    void initializeEditor(container);
    return () => {
      active = false;
      actions.current = null;
      stopTracking?.();
      editor?.destroy();
    };
  }, [context]);

  return { containerRef, actions, view };
}
