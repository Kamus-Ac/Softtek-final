"use client";

import { useState } from "react";
import Link from "next/link";
import "grapesjs/dist/css/grapes.min.css";
import { routes } from "@/config/routes";
import { useGrapesWorkspace } from "../../hooks/use-grapes-workspace";
import type { PageDocumentV1 } from "../../types/page-document";
import type { RestaurantPageContext } from "../../types/restaurant-widgets";
import styles from "./GrapesEditor.module.css";

const saveDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "medium" });
const buttonStyle = "rounded border px-3 py-1 disabled:opacity-50";

export function GrapesEditor({ restaurantId, context }: { restaurantId: string; context: RestaurantPageContext | null }) {
  const { containerRef, actions, view, hasChangesForPreview } = useGrapesWorkspace(context);
  const { phase, dirty, saved, error, blocked, canRemove, pending } = view;
  const [document, setDocument] = useState<PageDocumentV1>();
  const [diagnosticMessage, setDiagnosticMessage] = useState("");
  const [diagnosticFailed, setDiagnosticFailed] = useState(false);

  function runDiagnostic(action: "capture" | "reload") {
    const diagnostic = actions.current?.diagnostic;
    if (!diagnostic) return;
    try {
      if (action === "capture") {
        setDocument(diagnostic.capture().normalized);
        setDiagnosticMessage("Proyecto y documento V1 válidos.");
      } else {
        diagnostic.reload();
        setDiagnosticMessage("Proyecto recargado en memoria.");
      }
      setDiagnosticFailed(false);
    } catch (error) {
      setDocument(undefined);
      setDiagnosticFailed(true);
      setDiagnosticMessage(error instanceof Error ? error.message : "No se pudo validar el proyecto.");
    }
  }

  return (
    <div className="overflow-x-auto">
      {phase === "loading-editor" && <p role="status">Cargando el editor…</p>}
      {phase === "loading-draft" && <p role="status">Cargando borrador…</p>}
      {error && (
        <p role="alert" className="break-words">
          {phase === "recovery-error" ? "Error de recuperación. " : phase === "ready" && !blocked ? "Error de guardado. " : ""}
          {error}
        </p>
      )}
      {phase === "recovery-error" && (
        <button type="button" className={buttonStyle} onClick={() => actions.current?.openDemo()}>
          Abrir diseño inicial
        </button>
      )}
      {phase === "ready" && (context ? (
        <section aria-label="Borrador local" className="mb-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={buttonStyle} disabled={blocked || pending !== null}
              onClick={() => void actions.current?.save()}>Guardar borrador</button>
            {canRemove && (
              <button type="button" className={buttonStyle} disabled={pending !== null}
                onClick={() => void actions.current?.remove()}>Eliminar borrador anterior…</button>
            )}
            <p role="status">
              {pending === "saving" ? "Guardando…" : pending === "removing" ? "Eliminando borrador…"
                : dirty ? "Cambios sin guardar." : blocked ? "Guardado no disponible."
                  : error ? "" : saved ? "Borrador guardado." : "Sin borrador guardado."}
            </p>
          </div>
          {saved && <p>Último guardado <time dateTime={saved.updatedAt}>{saveDate.format(new Date(saved.updatedAt))}</time> · Revisión {saved.revision}</p>}
          {dirty && <p>Guarda los cambios para verlos en la vista previa.</p>}
        </section>
      ) : <p className="mb-3">El guardado está disponible en el editor de demostración de Casa Oliva.</p>)}
      <nav aria-label="Navegación del editor" className="mb-3">
        <Link href={routes.editorPreview(restaurantId)} onNavigate={(event) => {
          if (pending || (hasChangesForPreview.current?.() && !window.confirm(
            "La vista previa solo muestra el último borrador guardado. Si sales ahora, perderás los cambios actuales. ¿Abrir la vista previa?",
          ))) event.preventDefault();
        }}>Abrir vista previa</Link>
      </nav>
      <div className={styles.workspace} inert={phase !== "ready"}
        style={{ visibility: phase === "ready" ? "visible" : "hidden" }}>
        <div ref={containerRef} />
      </div>
      {phase === "ready" && context && (
        <section aria-label="Diagnóstico del documento" className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonStyle} onClick={() => runDiagnostic("capture")}>Validar documento</button>
            <button type="button" className={buttonStyle}
              disabled={!document} onClick={() => runDiagnostic("reload")}>Recargar en memoria</button>
          </div>
          {diagnosticMessage && <p role={diagnosticFailed ? "alert" : "status"}>{diagnosticMessage}</p>}
          {document && (
            <details>
              <summary>Ver JSON normalizado</summary>
              <pre className="max-h-72 overflow-auto rounded border p-3">{JSON.stringify(document, null, 2)}</pre>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
