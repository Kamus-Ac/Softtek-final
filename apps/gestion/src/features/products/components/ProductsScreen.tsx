import { useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Product } from '@/types/domain';
import { ProductOptionsEditor } from './ProductOptionsEditor';
import { Panel } from '@/components/ui/Controls';
import { money } from '@/lib/format';
export function ProductsScreen({ c }: { c: Workspace }) {
  const [optionsProduct, setOptionsProduct] = useState<Product | null>(null);
  return (
    <>
      {optionsProduct && (
        <ProductOptionsEditor
          c={c}
          product={optionsProduct}
          close={() => setOptionsProduct(null)}
        />
      )}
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
                <button disabled={c.busy} onClick={() => setOptionsProduct(p)}>
                  Variantes y extras
                </button>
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
    </>
  );
}
