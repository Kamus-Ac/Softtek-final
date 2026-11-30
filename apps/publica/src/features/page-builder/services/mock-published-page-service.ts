import { casaOlivaPublication } from "@/mocks/published-pages";
import type { PublishedPageService } from "./published-page-service";

export const mockPublishedPageService: PublishedPageService = {
  async getByRestaurantId(restaurantId) {
    return restaurantId === casaOlivaPublication.document.restaurantId
      ? structuredClone(casaOlivaPublication)
      : null;
  },
};
