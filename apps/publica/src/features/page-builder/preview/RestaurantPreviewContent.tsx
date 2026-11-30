"use client";

import { useEffect, useId, useState } from "react";
import { PageRenderer } from "../renderer/PageRenderer";
import { validateDemoDraftContent } from "../schemas/page-draft";
import { createLocalPageDraftRepository } from "../services/local-page-draft-repository";
import { pageDeviceWidths } from "../theme/page-preset";
import { PageDraftError, type PageDraftV1 } from "../types/page-draft";
import type { RestaurantPageContext } from "../types/restaurant-widgets";

type PreviewState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "ready"; draft: Pick<PageDraftV1, "normalized" | "updatedAt" | "revision"> }
  | { status: "error"; message: string };

const savedDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "medium" });

export function RestaurantPreviewContent({ context }: { context: RestaurantPageContext }) {
  const [state, setState] = useState<PreviewState>({ status: "loading" });
  const [maxWidth, setMaxWidth] = useState<string | undefined>();
  const deviceId = useId();
  const { restaurantId } = context;

  useEffect(() => {
    let active = true;
    const repository = createLocalPageDraftRepository(validateDemoDraftContent);
    void repository.get(restaurantId).then((result) => {
      if (!active) return;
      if (result.kind === "missing") {
        setState({ status: "missing" });
      } else if (result.kind === "invalid") {
        setState({ status: "error", message: `Borrador corrupto o incompatible. ${result.error.message}` });
      } else {
        const { normalized, updatedAt, revision } = result.draft;
        setState({ status: "ready", draft: { normalized, updatedAt, revision } });
      }
    }).catch((error: unknown) => {
      if (!active) return;
      setState({ status: "error", message: error instanceof PageDraftError && error.code === "unavailable"
        ? "El navegador bloqueó el acceso al almacenamiento local." : "No se pudo leer el borrador local." });
    });
    return () => { active = false; };
  }, [restaurantId]);

  if (state.status === "loading") return <p role="status">Cargando borrador…</p>;
  if (state.status === "missing") return <p role="status">Todavía no hay un borrador guardado. Regresa al editor para guardar tu diseño.</p>;
  if (state.status === "error") return <p role="alert" className="break-words">{state.message}</p>;
  const { draft } = state;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p>Revisión {draft.revision} · Último guardado <time dateTime={draft.updatedAt}>{savedDate.format(new Date(draft.updatedAt))}</time></p>
        <label htmlFor={deviceId}>Ancho de vista previa</label>
        <select id={deviceId} className="rounded border px-2 py-1" value={maxWidth ?? ""}
          onChange={(event) => setMaxWidth(event.target.value || undefined)}>
          <option value="">Ancho disponible</option>
          <option value={pageDeviceWidths.tablet}>Tableta (hasta {pageDeviceWidths.tablet})</option>
          <option value={pageDeviceWidths.mobile}>Móvil (hasta {pageDeviceWidths.mobile})</option>
        </select>
      </div>
      <div className="mx-auto w-full min-w-0" style={{ maxWidth }}>
        <PageRenderer document={draft.normalized} restaurantId={restaurantId} context={context} />
      </div>
    </>
  );
}
