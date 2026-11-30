import type { RestaurantSummary } from "@/features/restaurants/types/restaurant";
import { normalizeRestaurantTerm } from "./restaurant-search-text";

function distinctOptions(values: string[]) {
  const byTerm = new Map<string, string>();
  for (const value of values) {
    const label = value.trim();
    const term = normalizeRestaurantTerm(label);
    if (term && !byTerm.has(term)) byTerm.set(term, label);
  }
  return [...byTerm.values()].sort((left, right) => left.localeCompare(right, "es-MX"));
}

export function getCatalogSearchOptions(restaurants: readonly RestaurantSummary[]) {
  return {
    cities: distinctOptions(restaurants.map(({ location }) => location.city)),
    cuisines: distinctOptions(restaurants.flatMap(({ cuisines }) => cuisines)),
  };
}
