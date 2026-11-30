import Link from "next/link";
import { getDirectoryPageWindow } from "../utils/directory-pagination";
import { restaurantDirectoryHref, type RestaurantSearchFilters } from "../utils/search-params";

const linkStyle = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-stone-300 px-3 text-emerald-900 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const inactiveStyle = "inline-flex min-h-11 items-center rounded-md px-3 text-stone-600";

function DirectionLink({ page, label, filters }: {
  page?: number;
  label: string;
  filters: RestaurantSearchFilters;
}) {
  return page !== undefined ? (
    <Link className={linkStyle} href={restaurantDirectoryHref(filters, page)}>{label}</Link>
  ) : <span role="link" aria-disabled="true" className={inactiveStyle}>{label}</span>;
}

export function DirectoryPagination({ page, lastPage, filters }: {
  page: number;
  lastPage: number;
  filters: RestaurantSearchFilters;
}) {
  if (lastPage <= 1) return null;

  return (
    <nav aria-label="Paginación de restaurantes">
      <ul className="flex flex-wrap items-center gap-2">
        <li><DirectionLink page={page > 1 ? page - 1 : undefined} label="Anterior" filters={filters} /></li>
        {getDirectoryPageWindow(page, lastPage).map((number, index) => {
          if (number === "gap") return <li key={`gap-${index}`} aria-hidden="true" className="px-1">…</li>;
          return (
            <li key={number}>
              {number === page ? (
                <span aria-current="page" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md bg-emerald-900 px-3 font-semibold text-white">
                  <span className="sr-only">Página </span>{number}
                </span>
              ) : (
                <Link aria-label={`Página ${number}`} className={linkStyle} href={restaurantDirectoryHref(filters, number)}>
                  {number}
                </Link>
              )}
            </li>
          );
        })}
        <li><DirectionLink page={page < lastPage ? page + 1 : undefined} label="Siguiente" filters={filters} /></li>
      </ul>
    </nav>
  );
}
