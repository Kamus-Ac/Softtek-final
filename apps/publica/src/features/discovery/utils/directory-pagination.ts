import type { RestaurantListPage } from "@/features/restaurants/services/restaurant-service";

export const restaurantDirectoryPageSize = 12;

export function getDirectoryPageDetails({ items, page, pageSize, total }: RestaurantListPage) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const offset = items.length ? (page - 1) * pageSize : 0;
  return {
    lastPage,
    outOfRange: page > lastPage,
    firstResult: items.length ? offset + 1 : 0,
    lastResult: offset + items.length,
  };
}

export function getDirectoryPageWindow(page: number, lastPage: number): (number | "gap")[] {
  const numbers = [...new Set([1, page - 1, page, page + 1, lastPage])]
    .filter((number) => number >= 1 && number <= lastPage);
  return numbers.flatMap<number | "gap">((number, index) => {
    const previous = numbers[index - 1];
    if (index === 0 || number === previous + 1) return [number];
    return [number === previous + 2 ? previous + 1 : "gap", number];
  });
}
