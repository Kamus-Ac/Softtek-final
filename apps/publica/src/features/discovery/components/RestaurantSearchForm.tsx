import { routes } from "@/config/routes";
import { normalizeRestaurantTerm } from "../utils/restaurant-search-text";
import { maxRestaurantSearchLength, restaurantSearchFields, type RestaurantSearchFilters } from "../utils/search-params";

const fieldStyle = "min-h-11 w-full rounded-md border border-stone-500 bg-white px-3 text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

export function RestaurantSearchForm({ cities, filters = {} }: {
  cities: readonly string[];
  filters?: RestaurantSearchFilters;
}) {
  const city = filters.city ?? "";
  const matchingCity = cities.find((option) => normalizeRestaurantTerm(option) === normalizeRestaurantTerm(city));

  return (
    <form action={routes.restaurants} method="get" role="search" aria-label="Buscar restaurantes"
      className="grid gap-4 rounded-xl border border-stone-300 bg-white p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
      {filters.cuisines?.map((cuisine) => (
        <input key={cuisine} type="hidden" name={restaurantSearchFields.cuisine} value={cuisine} />
      ))}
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
          {city && !matchingCity && <option value={city}>{city}</option>}
        </select>
      </div>
      <button type="submit"
        className="min-h-11 rounded-md bg-emerald-900 px-5 font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
        Buscar
      </button>
    </form>
  );
}
