import Form from "next/form";
import { routes } from "@/config/routes";
import { restaurantSortValues, type RestaurantSort } from "../types/restaurant-filters";
import { normalizeRestaurantTerm } from "../utils/restaurant-search-text";
import { maxRestaurantSearchLength, restaurantSearchFields, type RestaurantSearchFilters } from "../utils/search-params";

const fieldStyle = "min-h-11 w-full rounded-md border border-stone-500 bg-white px-3 text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const sortLabels: Record<RestaurantSort, string> = {
  default: "Orden predeterminado",
  "name-asc": "Nombre de A a Z",
  "name-desc": "Nombre de Z a A",
};

export function RestaurantSearchForm({ cities, cuisineOptions, filters = {} }: {
  cities: readonly string[];
  cuisineOptions?: readonly string[];
  filters?: RestaurantSearchFilters;
}) {
  const city = filters.city ?? "";
  const matchingCity = cities.find((option) => normalizeRestaurantTerm(option) === normalizeRestaurantTerm(city));
  const selected = new Set(filters.cuisines?.map(normalizeRestaurantTerm));
  const known = new Set(cuisineOptions?.map(normalizeRestaurantTerm));
  const selectedOutsideCatalog = filters.cuisines?.filter((cuisine) => !known.has(normalizeRestaurantTerm(cuisine))) ?? [];
  const columns = cuisineOptions === undefined ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" : "sm:grid-cols-2";

  return (
    <Form action={routes.restaurants} role="search" aria-label="Buscar restaurantes"
      className={`grid gap-4 rounded-xl border border-stone-300 bg-white p-4 sm:items-end ${columns}`}>
      <div className="min-w-0 space-y-1">
        <label htmlFor="restaurant-query" className="block font-medium">Nombre o descripción</label>
        <input id="restaurant-query" name={restaurantSearchFields.query} type="search"
          defaultValue={filters.query ?? ""} maxLength={maxRestaurantSearchLength}
          placeholder="Por ejemplo, Casa Oliva" className={fieldStyle} />
      </div>
      <div className="min-w-0 space-y-1">
        <label htmlFor="restaurant-city" className="block font-medium">Ciudad</label>
        <select id="restaurant-city" name={restaurantSearchFields.city} defaultValue={matchingCity ?? city}
          className={fieldStyle} disabled={cities.length === 0 && !city}>
          <option value="">{cities.length || city ? "Todas las ciudades" : "Sin ciudades disponibles"}</option>
          {cities.map((city) => <option key={city} value={city}>{city}</option>)}
          {city && !matchingCity && <option value={city}>{city} (fuera del catálogo)</option>}
        </select>
      </div>
      {cuisineOptions !== undefined && (
        <>
          <fieldset className="min-w-0 sm:col-span-2">
            <legend className="mb-1 font-medium">Tipos de cocina</legend>
            {cuisineOptions.length === 0 && <p className="text-sm text-stone-700">El catálogo no ofrece opciones de cocina.</p>}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {[...cuisineOptions, ...selectedOutsideCatalog].map((cuisine) => {
                const term = normalizeRestaurantTerm(cuisine);
                return (
                  <label key={cuisine} className="flex min-h-11 max-w-full items-center gap-2">
                    <input type="checkbox" name={restaurantSearchFields.cuisine} value={cuisine} defaultChecked={selected.has(term)}
                      className="size-5 shrink-0 accent-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800" />
                    <span className="wrap-anywhere">{cuisine}{!known.has(term) && " (fuera del catálogo)"}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="min-w-0 space-y-1">
            <label htmlFor="restaurant-sort" className="block font-medium">Ordenar por</label>
            <select id="restaurant-sort" name={restaurantSearchFields.sort} defaultValue={filters.sort ?? "default"} className={fieldStyle}>
              {restaurantSortValues.map((sort) => <option key={sort} value={sort}>{sortLabels[sort]}</option>)}
            </select>
          </div>
        </>
      )}
      <button type="submit"
        className="min-h-11 rounded-md bg-emerald-900 px-5 font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 sm:justify-self-start">
        Buscar
      </button>
    </Form>
  );
}
