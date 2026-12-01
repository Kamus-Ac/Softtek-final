import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel } from '@/components/ui/Controls';
import { money } from '@/lib/format';
export function ProductsScreen({ c }: { c: Workspace }) {
  return (
    <Panel
      title="Menú y productos"
      actions={
        <button onClick={() => c.setModal({ kind: 'product' })}>
          + Producto
        </button>
      }
    >
      <div className="list">
        {c.data.products?.map((p) => (
          <article className="list-row" key={p.id}>
            <div>
              <strong>{p.name}</strong>
              <small>
                {p.category} · {money(p.priceCents)} ·{' '}
                {p.active ? 'Disponible' : 'Oculto'}
              </small>
            </div>
            <div className="actions">
              <button
                onClick={() => c.setModal({ kind: 'product', product: p })}
              >
                Editar
              </button>
              <button
                disabled={c.busy}
                onClick={() =>
                  void c.run(async () => {
                    await c.mutate('/products/' + p.id, 'PATCH', {
                      ...p,
                      active: !p.active,
                    });
                  })
                }
              >
                {p.active ? 'Ocultar' : 'Activar'}
              </button>
            </div>
          </article>
        ))}
      </div>
    </Panel>
  );
}
