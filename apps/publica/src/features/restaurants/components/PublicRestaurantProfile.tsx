import { PageRenderer } from "@/features/page-builder/renderer/PageRenderer";
import { projectRestaurantPageContext } from "@/features/page-builder/services/project-restaurant-page-context";
import type { PublishedPageResolution } from "@/features/page-builder/services/published-page-service";
import type { Menu } from "../types/menu";
import type { RestaurantDetail } from "../types/restaurant";
import { RestaurantScreen } from "./RestaurantScreen";

export function PublicRestaurantProfile({ restaurant, menu, publication }: {
  restaurant: RestaurantDetail;
  menu: Menu | null;
  publication: PublishedPageResolution;
}) {
  return (
    <main>
      {publication.status === "published" ? (
        <PageRenderer document={publication.publication.document} restaurantId={restaurant.id}
          context={projectRestaurantPageContext(restaurant, menu)} />
      ) : <RestaurantScreen restaurant={restaurant} menu={menu} />}
    </main>
  );
}
