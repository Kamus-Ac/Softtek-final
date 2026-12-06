import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel } from '@/components/ui/Controls';
export function RestaurantsScreen({ c }: { c: Workspace }) {
  return (
    <Panel
      title="Restaurantes de la plataforma"
      actions={
        <button onClick={() => c.setModal({ kind: 'restaurant' })}>
          + Restaurante
        </button>
      }
    >
      {c.restaurants.map((r) => (
        <article className="list-row" key={r.id}>
          <div>
            <strong>{r.name}</strong>
            <small>
              {r.city} · /{r.slug}
            </small>
          </div>
          <button onClick={() => c.selectRestaurant(r.id)}>Administrar</button>
        </article>
      ))}
      <p>
        Después de crear un restaurante, puedes dar de alta a su propietario
        desde Equipo.
      </p>
    </Panel>
  );
}
