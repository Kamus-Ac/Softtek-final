import type { Editor, ProjectData } from "grapesjs";
import { requirePageValue } from "../../schemas/page-values";
import type { MenuWidgetOptions } from "../../types/menu-widget";
import type { PageDocumentIdentity } from "../../types/page-document";
import { convertEditableProject } from "./project-conversion";

export interface EditablePageProjectV1 extends PageDocumentIdentity {
  formatVersion: 1;
  editor: "grapesjs";
  editorVersion: "0.23.9";
  project: ProjectData;
}

export function readEditableProject(editor: Editor, identity: PageDocumentIdentity): EditablePageProjectV1 {
  requirePageValue(!editor.getEditing(), "project", "Termina la edición de texto y vuelve a intentarlo.");
  return { formatVersion: 1, editor: "grapesjs", editorVersion: "0.23.9", ...identity, project: editor.getProjectData() };
}

export function createProjectDiagnostic(
  editor: Editor,
  identity: PageDocumentIdentity,
  menuDefaults: MenuWidgetOptions,
  presetRules: readonly unknown[] = editor.getProjectData().styles,
) {
  let captured: EditablePageProjectV1 | undefined;

  return {
    capture() {
      captured = undefined;
      const editable = readEditableProject(editor, identity);
      const normalized = convertEditableProject(editable.project, identity, presetRules, menuDefaults);
      captured = editable;
      return { editable: captured, normalized };
    },
    reload() {
      requirePageValue(captured, "project", "Valida el proyecto antes de recargar.");
      requirePageValue(JSON.stringify(readEditableProject(editor, identity).project) === JSON.stringify(captured.project),
        "project", "El lienzo cambió. Vuelve a validar el diseño actual.");
      convertEditableProject(captured.project, identity, presetRules, menuDefaults);
      editor.loadProjectData(structuredClone(captured.project));
      editor.UndoManager.clear();
      editor.clearDirtyCount();
    },
  };
}
