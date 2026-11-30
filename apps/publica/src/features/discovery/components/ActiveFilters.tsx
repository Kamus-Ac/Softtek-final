import Link from "next/link";
import { removeRestaurantCriterion, restaurantDirectoryHref, type RestaurantSearchFilters } from "../utils/search-params";

export function ActiveFilters({ filters }: { filters: RestaurantSearchFilters }) {
  const { query, city, cuisines } = filters;
  const criteria = [
    ...(query ? [{ type: "query", label: "Texto", name: "texto", value: query }] as const : []),
    ...(city ? [{ type: "city", label: "Ciudad", name: "ciudad", value: city }] as const : []),
    ...(cuisines ?? []).map((value) => ({ type: "cuisine", label: "Cocina", name: "cocina", value }) as const),
  ];
  if (criteria.length === 0) return null;

  return (
    <ul aria-label="Criterios de búsqueda" className="flex flex-wrap gap-2 text-sm text-stone-800">
      {criteria.map((criterion) => (
        <li key={`${criterion.type}:${criterion.value}`} className="min-w-0 max-w-full">
          <Link href={restaurantDirectoryHref(removeRestaurantCriterion(filters, criterion))}
            aria-label={`Quitar filtro de ${criterion.name} ${criterion.value}`}
            className="flex min-h-11 items-center gap-2 rounded-md bg-stone-100 px-3 py-2 no-underline hover:bg-stone-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
            <span className="min-w-0 wrap-anywhere">{criterion.label} <strong>{criterion.value}</strong></span>
            <span aria-hidden="true" className="text-base">×</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
