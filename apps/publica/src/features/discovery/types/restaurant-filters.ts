import type { CuisineType } from "@/features/restaurants/types/restaurant";

export const restaurantSortValues = ["default", "name-asc", "name-desc"] as const;
export type RestaurantSort = typeof restaurantSortValues[number];

export interface RestaurantPagination {
  /** Número de página a partir de 1. */
  page: number;
  pageSize: number;
}

export interface RestaurantFilters {
  query?: string;
  city?: string;
  cuisines?: readonly CuisineType[];
  sort?: RestaurantSort;
  partySize?: number;
  pagination?: RestaurantPagination;
}
