import "server-only";

import { dataServices } from "@/lib/data-services";
import type { RestaurantDetail } from "../types/restaurant";

export async function getPublicRestaurantMenu(restaurant: RestaurantDetail) {
  return restaurant.menu ?? await dataServices.restaurants.getMenu(restaurant.id);
}
