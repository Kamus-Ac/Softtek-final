import { routes } from "@/config/routes";
import type { RestaurantFilters } from "../types/restaurant-filters";
import { normalizeRestaurantTerm } from "./restaurant-search-text";

export const restaurantSearchFields = { query: "query", city: "city", cuisine: "cuisine", page: "page" } as const;
export const maxRestaurantSearchLength = 160;

export type RestaurantSearchParams = Readonly<Record<string, string | readonly string[] | undefined>>;
export type RestaurantSearchFilters = Pick<RestaurantFilters, "query" | "city" | "cuisines">;

function readTerm(value: string | readonly string[] | undefined) {
  if (typeof value !== "string") return undefined;
  const term = value.trim().replace(/\s+/gu, " ");
  return term && term.length <= maxRestaurantSearchLength && !/[\p{Cc}\uFFFD]/u.test(term) ? term : undefined;
}

export function readRestaurantSearchParams(params: RestaurantSearchParams): RestaurantSearchFilters {
  const query = readTerm(params[restaurantSearchFields.query]);
  const city = readTerm(params[restaurantSearchFields.city]);
  const cuisine = params[restaurantSearchFields.cuisine];
  const cuisines = new Map<string, string>();
  for (const raw of typeof cuisine === "string" ? [cuisine] : cuisine ?? []) {
    const term = readTerm(raw);
    if (!term) continue;
    const normalized = normalizeRestaurantTerm(term);
    if (normalized && !cuisines.has(normalized)) cuisines.set(normalized, term);
  }
  return {
    ...(query && { query }),
    ...(city && { city }),
    ...(cuisines.size && { cuisines: [...cuisines.values()] }),
  };
}

export function readRestaurantPage(value: string | readonly string[] | undefined) {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value.trim())) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function restaurantDirectoryHref(filters: RestaurantSearchFilters, page = 1) {
  const { query, city, cuisines } = readRestaurantSearchParams({
    [restaurantSearchFields.query]: filters.query,
    [restaurantSearchFields.city]: filters.city,
    [restaurantSearchFields.cuisine]: filters.cuisines,
  });
  const params = new URLSearchParams();
  if (query) params.set(restaurantSearchFields.query, query);
  if (city) params.set(restaurantSearchFields.city, city);
  for (const cuisine of cuisines ?? []) params.append(restaurantSearchFields.cuisine, cuisine);
  if (Number.isSafeInteger(page) && page > 1) params.set(restaurantSearchFields.page, String(page));
  const search = params.toString();
  return search ? `${routes.restaurants}?${search}` : routes.restaurants;
}
