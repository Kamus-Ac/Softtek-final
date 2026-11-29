import { useId } from "react";
import { validatePageDocument } from "../schemas/page-document";
import { requirePageValue } from "../schemas/page-values";
import type { PageDocumentV1 } from "../types/page-document";
import type { RestaurantPageContext } from "../types/restaurant-widgets";
import { BlockRenderer } from "./BlockRenderer";
import { buildPageStyles } from "./page-renderer-styles";

export function PageRenderer({ document, restaurantId, context }: {
  document: PageDocumentV1;
  restaurantId: string;
  context: RestaurantPageContext | null;
}) {
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "-");
  const page = validatePageDocument(document, restaurantId);
  requirePageValue(!context || context.restaurantId === restaurantId, "context.restaurantId",
    "El contexto operativo corresponde a otro restaurante.");

  return (
    <div data-page-renderer={instanceId}>
      <style>{buildPageStyles(page, instanceId)}</style>
      <article data-page-root="" data-page-document={page.documentId} aria-label="Página personalizada">
        {page.blocks.map((block) => <BlockRenderer key={block.id} block={block} context={context} />)}
      </article>
    </div>
  );
}
