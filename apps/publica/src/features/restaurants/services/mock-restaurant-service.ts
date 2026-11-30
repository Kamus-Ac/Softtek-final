import { demoRestaurantSlug } from "@/config/routes";
import type { RestaurantFilters, RestaurantPagination } from "@/features/discovery/types/restaurant-filters";
import { normalizeRestaurantTerm } from "@/features/discovery/utils/restaurant-search-text";
import { mockRestaurants } from "@/mocks/restaurants";
import type { RestaurantDetail, RestaurantSummary } from "../types/restaurant";
import type { RestaurantService } from "./restaurant-service";

function summarize({ id, slug, name, description, cuisines, location, coverImage }: RestaurantDetail): RestaurantSummary {
  const { city, state, country } = location;
  return {
    id,
    slug,
    name,
    ...(description && { description }),
    cuisines: [...cuisines],
    location: { city, state, country },
    ...(coverImage && { coverImage: { ...coverImage } }),
  };
}

function paginate(matches: readonly RestaurantDetail[], { page, pageSize }: RestaurantPagination) {
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("La página y su tamaño deben ser enteros positivos.");
  }
  const start = (page - 1) * pageSize;
  return start >= matches.length ? [] : matches.slice(start, start + pageSize);
}

export function createMockRestaurantService(catalog: readonly RestaurantDetail[]): RestaurantService {
  function matchRestaurants({ query, city, cuisines }: RestaurantFilters = {}) {

    const search = normalizeRestaurantTerm(query ?? "");
    const normalizedCity = normalizeRestaurantTerm(city ?? "");
    const requestedCuisines = cuisines?.map(normalizeRestaurantTerm).filter(Boolean) ?? [];

    // El directorio delegará el filtro por tamaño del grupo al servicio de disponibilidad.
    return catalog.filter((restaurant) => {
      const matchesQuery = normalizeRestaurantTerm(restaurant.name).includes(search) ||
        normalizeRestaurantTerm(restaurant.description ?? "").includes(search);
      const matchesCity = !normalizedCity || normalizeRestaurantTerm(restaurant.location.city) === normalizedCity;
      const matchesCuisine = requestedCuisines.length === 0 ||
        restaurant.cuisines.some((cuisine) => requestedCuisines.includes(normalizeRestaurantTerm(cuisine)));

      return matchesQuery && matchesCity && matchesCuisine;
    });

  }

  return {
    async list(filters) {
      const matches = matchRestaurants(filters);
      return (filters?.pagination ? paginate(matches, filters.pagination) : matches).map(summarize);
    },

    async listPage(filters) {
      const matches = matchRestaurants(filters);
      const { page, pageSize } = filters.pagination;
      return {
        items: paginate(matches, filters.pagination).map(summarize),
        page,
        pageSize,
        total: matches.length,
      };
    },

    async getBySlug(slug) {
      const target = slug === demoRestaurantSlug ? "casa-oliva" : slug;
      const restaurant = catalog.find((restaurant) => restaurant.slug === target);
      return restaurant ? structuredClone(restaurant) : null;
    },

    async getMenu(restaurantId) {
      const menu = catalog.find((restaurant) => restaurant.id === restaurantId)?.menu;
      return menu ? structuredClone(menu) : null;
    },
  };
}

export const mockRestaurantService = createMockRestaurantService(mockRestaurants);
