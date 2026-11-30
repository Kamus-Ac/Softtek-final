import Link from "next/link";
import { routes } from "@/config/routes";
import { RestaurantCard } from "@/features/restaurants/components/RestaurantCard";
import type { RestaurantListPage } from "@/features/restaurants/services/restaurant-service";
import { getDirectoryPageDetails } from "../utils/directory-pagination";
import { restaurantDirectoryHref, type RestaurantSearchFilters } from "../utils/search-params";
import { ActiveFilters } from "./ActiveFilters";
import { DirectoryPagination } from "./DirectoryPagination";
import { RestaurantSearchForm } from "./RestaurantSearchForm";

export function RestaurantDirectoryScreen({ listing, cities, cuisines, filters, catalogEmpty }: {
  listing: RestaurantListPage;
  cities: readonly string[];
  cuisines: readonly string[];
  filters: RestaurantSearchFilters;
  catalogEmpty: boolean;
}) {
  const { items, page, total } = listing;
  const { lastPage, outOfRange, firstResult, lastResult } = getDirectoryPageDetails(listing);
  const isFiltered = Boolean(filters.query || filters.city || filters.cuisines?.length);
  const linkStyle = "font-medium text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

  return (
    <main className="space-y-6 text-stone-950">
      <header className="space-y-2">
        <h1>Directorio de restaurantes</h1>
        <p className="text-stone-700">Restaurantes ficticios para la demostración.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <Link href={routes.home} className={linkStyle}>Volver al inicio</Link>
          {isFiltered && <Link href={restaurantDirectoryHref({ sort: filters.sort })} className={linkStyle}>Quitar filtros</Link>}
        </div>
      </header>
      <RestaurantSearchForm key={restaurantDirectoryHref(filters, page)} cities={cities} cuisineOptions={cuisines} filters={filters} />
      <ActiveFilters filters={filters} />
      <section aria-labelledby="results-heading" className="space-y-3">
        <h2 id="results-heading" className="text-xl font-semibold">Resultados</h2>
        {outOfRange ? (
          <div className="space-y-2">
            <p className="text-stone-700">La página {page} no está disponible.</p>
            {total > 0 && <p className="text-sm text-stone-700">{total === 1 ? "1 restaurante" : `${total} restaurantes`}</p>}
            <Link href={restaurantDirectoryHref(filters, lastPage)} className={linkStyle}>Ir a la página {lastPage}</Link>
          </div>
        ) : items.length === 0 ? (
          <p className="text-stone-700">{catalogEmpty
            ? "Todavía no hay restaurantes en el catálogo."
            : "No encontramos restaurantes que coincidan con tu búsqueda. Puedes cambiar la búsqueda o quitar los filtros."}</p>
        ) : (
          <>
            <p className="text-sm text-stone-700">
              {total === 1 ? "1 restaurante" : `Mostrando ${firstResult}–${lastResult} de ${total} restaurantes`}
            </p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((restaurant) => <li key={restaurant.id}><RestaurantCard restaurant={restaurant} /></li>)}
            </ul>
            <DirectoryPagination page={page} lastPage={lastPage} filters={filters} />
          </>
        )}
      </section>
    </main>
  );
}
