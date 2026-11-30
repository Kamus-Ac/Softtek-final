import type { RestaurantService } from "@/features/restaurants/services/restaurant-service";
import { getCatalogSearchOptions } from "../utils/catalog-search-options";
import { restaurantDirectoryPageSize } from "../utils/directory-pagination";
import { readRestaurantPage, readRestaurantSearchParams, restaurantSearchFields, type RestaurantSearchParams } from "../utils/search-params";

export async function getRestaurantDirectory(service: RestaurantService, params: RestaurantSearchParams) {
  const filters = readRestaurantSearchParams(params);
  const page = readRestaurantPage(params[restaurantSearchFields.page]);
  const [listing, catalog] = await Promise.all([
    service.listPage({ ...filters, pagination: { page, pageSize: restaurantDirectoryPageSize } }),
    service.list(),
  ]);

  return { listing, filters, cities: getCatalogSearchOptions(catalog).cities, catalogEmpty: catalog.length === 0 };
}
