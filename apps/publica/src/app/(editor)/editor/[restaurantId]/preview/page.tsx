import type { Metadata } from "next";
import Link from "next/link";
import { routes } from "@/config/routes";
import { RestaurantPreviewContent } from "@/features/page-builder/preview/RestaurantPreviewContent";
import { getRestaurantPageContext } from "@/features/page-builder/services/get-restaurant-page-context";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function EditorPreviewPage({
  params,
}: PageProps<"/editor/[restaurantId]/preview">) {
  const { restaurantId: segment } = await params;
  const restaurantId = decodeURIComponent(segment);
  const context = await getRestaurantPageContext(restaurantId);

  return (
    <main className="space-y-4 px-4 py-4 sm:px-6">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h1>Vista previa local</h1>
        {context && <p>{context.name}</p>}
        <Link href={routes.editor(restaurantId)} prefetch={false}>Volver al editor</Link>
      </header>
      {context ? <RestaurantPreviewContent key={context.restaurantId} context={context} /> : (
        <p role="status">Este identificador no tiene un restaurante asociado para la vista previa.</p>
      )}
    </main>
  );
}
