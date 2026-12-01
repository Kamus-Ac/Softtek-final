import Link from 'next/link';
import { Field } from '@/components/ui/Field';
import { getDirectory } from '@/features/restaurants/services/public-api';
import { errorMessage } from '@/lib/format';

export async function DirectoryScreen({
  filters,
}: {
  filters: Record<string, string>;
}) {
  let restaurants;
  try {
    restaurants = await getDirectory(filters);
  } catch (error) {
    return (
      <section className="card">
        <h1>No se pudo cargar el directorio</h1>
        <p role="alert">{errorMessage(error)}</p>
        <Link href="/">Volver a intentar</Link>
      </section>
    );
  }
  return (
    <>
      <section className="intro">
        <span className="eyebrow">DESCUBRE · ELIGE · RESERVA</span>
        <h1>Tu próxima mesa empieza aquí</h1>
        <p>Consulta el menú y reserva en el restaurante que elijas.</p>
      </section>
      <form action="/" className="filters">
        <Field label="Nombre" name="q" defaultValue={filters.q} />
        <Field label="Ciudad" name="city" defaultValue={filters.city} />
        <Field
          label="Tipo de cocina"
          name="cuisine"
          defaultValue={filters.cuisine}
        />
        <Field
          label="Personas"
          name="guests"
          defaultValue={filters.guests || 2}
          type="number"
          min="1"
          max="30"
        />
        <button>Buscar restaurantes</button>
      </form>
      <section className="restaurant-grid">
        {restaurants.length ? (
          restaurants.map((r) => (
            <article className="restaurant-card" key={r.id}>
              <span className="eyebrow">{r.cuisine}</span>
              <h2>{r.name}</h2>
              <p>{r.city}</p>
              <p>
                {r.description || 'Conoce nuestro menú y reserva una mesa.'}
              </p>
              <Link className="primary" href={'/' + r.slug}>
                Ver restaurante y reservar
              </Link>
            </article>
          ))
        ) : (
          <p>
            No hay restaurantes publicados con esos filtros. Publica una página
            desde Gestión para verla aquí.
          </p>
        )}
      </section>
    </>
  );
}
