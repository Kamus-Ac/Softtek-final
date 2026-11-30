import Link from "next/link";
import { routes } from "@/config/routes";
import { RestaurantSearchForm } from "@/features/discovery/components/RestaurantSearchForm";
import { getCatalogSearchOptions } from "@/features/discovery/utils/catalog-search-options";
import { restaurantDirectoryHref } from "@/features/discovery/utils/search-params";
import { RestaurantCard } from "@/features/restaurants/components/RestaurantCard";
import type { RestaurantSummary } from "@/features/restaurants/types/restaurant";

export function HomeScreen({ restaurants }: { restaurants: readonly RestaurantSummary[] }) {
  const { cities, cuisines } = getCatalogSearchOptions(restaurants);
  const selection = restaurants.slice(0, 3);

  return (
    <main className="space-y-10 text-stone-950">
      <section aria-labelledby="home-heading" className="space-y-5 rounded-2xl border border-stone-200 bg-stone-100 px-4 py-7 sm:p-8">
        <div className="max-w-2xl space-y-2">
          <h1 id="home-heading" className="text-3xl sm:text-4xl">Encuentra dónde comer</h1>
          <p className="leading-relaxed text-stone-700">Busca restaurantes por nombre o ciudad y explora las cocinas del catálogo de demostración.</p>
        </div>
        <RestaurantSearchForm cities={cities} />
      </section>

      <section aria-labelledby="cuisines-heading" className="space-y-3">
        <h2 id="cuisines-heading" className="text-xl font-semibold">Explora por tipo de cocina</h2>
        {cuisines.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {cuisines.map((cuisine) => (
              <li key={cuisine}>
                <Link href={restaurantDirectoryHref({ cuisines: [cuisine] })}
                  className="inline-flex min-h-11 items-center rounded-full border border-stone-400 px-4 py-1 text-sm font-medium text-emerald-900 no-underline hover:bg-stone-100 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
                  {cuisine}
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-stone-700">Por ahora no hay tipos de cocina para explorar.</p>}
      </section>

      <section aria-labelledby="discovery-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="discovery-heading" className="text-xl font-semibold">Restaurantes para explorar</h2>
          <Link href={routes.restaurants}
            className="font-medium text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
            Ver todos los restaurantes
          </Link>
        </div>
        {selection.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {selection.map((restaurant) => <li key={restaurant.id}><RestaurantCard restaurant={restaurant} /></li>)}
          </ul>
        ) : <p className="text-stone-700">Todavía no hay restaurantes en el catálogo.</p>}
      </section>
    </main>
  );
}
