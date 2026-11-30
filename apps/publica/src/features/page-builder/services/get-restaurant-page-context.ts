import "server-only";

import { getPublicRestaurantMenu } from "@/features/restaurants/services/get-public-restaurant-menu";
import { dataServices } from "@/lib/data-services";
import type { RestaurantPageContext } from "../types/restaurant-widgets";
import { projectAvailabilityExample } from "../utils/restaurant-widget-preview";
import { projectRestaurantPageContext } from "./project-restaurant-page-context";

const demoAssociation = { editorId: "demo-restaurant", restaurantId: "rest-casa-oliva", slug: "casa-oliva" };
const demoDates = ["2036-06-10", "2036-06-09"] as const;
const demoPartySize = 2;

export async function getRestaurantPageContext(editorId: string): Promise<RestaurantPageContext | null> {
  if (editorId !== demoAssociation.editorId) return null;

  const restaurant = await dataServices.restaurants.getBySlug(demoAssociation.slug);
  if (restaurant?.id !== demoAssociation.restaurantId || restaurant.slug !== demoAssociation.slug) return null;

  const [menu, availability] = await Promise.all([
    getPublicRestaurantMenu(restaurant),
    Promise.all(demoDates.map(async (date) => {
      const result = await dataServices.availability.getAvailability({ restaurantId: restaurant.id, date, partySize: demoPartySize });
      return projectAvailabilityExample(date, demoPartySize, result);
    })),
  ]);
  return projectRestaurantPageContext(restaurant, menu, availability);
}
