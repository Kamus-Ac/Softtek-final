import Link from 'next/link';
import { Search } from 'lucide-react';
import { getDirectory } from '@/features/restaurants/services/public-api';
import { errorMessage } from '@/lib/format';
import type { Restaurant } from '@/types/domain';
import { DirectorySection } from './DirectorySection';
import { PromoBanner } from './PromoBanner';
import { Rail } from './Rail';
import { ReturnToSection } from './ReturnToSection';

const publishedFirst = (a: Restaurant, b: Restaurant) =>
  Number(Boolean(b.published)) - Number(Boolean(a.published));

export async function DirectoryScreen({
  filters,
}: {
  filters: Record<string, string>;
}) {
  const filtered = Object.keys(filters).length > 0;
  let all: Restaurant[];
  let results: Restaurant[];
  try {
    all = await getDirectory({}, { includeUnpublished: true });
    results = filtered
      ? await getDirectory(filters, { includeUnpublished: true })
      : all;
  } catch (error) {
    return (
      <section className="card">
        <h1>No se pudo cargar el directorio</h1>
        <p role="alert">{errorMessage(error)}</p>
        <Link href="/">Volver a intentar</Link>
      </section>
    );
  }
  const cuisines = [...new Set(all.map((r) => r.cuisine).filter(Boolean))];
  return (
    <div className="go-home">
      <h1 className="sr-only">Tu próxima mesa empieza aquí</h1>
      <form action="/" className="go-search" role="search">
        <Search size={24} aria-hidden />
        <input
          type="search"
          name="q"
          defaultValue={filters.q}
          placeholder="Buscar en zomak"
          aria-label="Buscar en zomak"
        />
        {filters.cuisine ? (
          <input type="hidden" name="cuisine" value={filters.cuisine} />
        ) : null}
      </form>
      {!filtered && all.length ? (
        <Rail className="go-banners" label="Novedades">
          {[...all].sort(publishedFirst).map((r, index) => (
            <PromoBanner key={r.id} restaurant={r} index={index} />
          ))}
        </Rail>
      ) : null}
      {cuisines.length ? (
        <nav className="go-carousel go-chips" aria-label="Categorías">
          {filtered ? (
            <Link href="/" className="go-chip">
              Todas
            </Link>
          ) : null}
          {cuisines.map((cuisine) => (
            <Link
              key={cuisine}
              href={'/?' + new URLSearchParams({ cuisine })}
              className={
                'go-chip' + (filters.cuisine === cuisine ? ' is-active' : '')
              }
              aria-current={filters.cuisine === cuisine ? 'page' : undefined}
            >
              {cuisine}
            </Link>
          ))}
        </nav>
      ) : null}
      {filtered ? (
        results.length ? (
          <DirectorySection title="Resultados" restaurants={results} />
        ) : (
          <p className="go-empty">
            No hay restaurantes con esos filtros.{' '}
            <Link href="/">Ver todos</Link>
          </p>
        )
      ) : all.length ? (
        <>
          <ReturnToSection restaurants={all} />
          <DirectorySection
            title="Destacado"
            restaurants={[...all].sort(publishedFirst)}
          />
          <DirectorySection title="Descubrir cerca de ti" restaurants={all} />
        </>
      ) : (
        <p className="go-empty">
          Aún no hay restaurantes en Zomak. Publica una página desde Gestión
          para verla aquí.
        </p>
      )}
    </div>
  );
}
