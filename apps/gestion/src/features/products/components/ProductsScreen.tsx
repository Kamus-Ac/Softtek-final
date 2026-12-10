import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Product } from '@/types/domain';
import { ProductOptionsEditor } from './ProductOptionsEditor';
import { InventoryPanel } from './InventoryPanel';
import { ProductKitchenEditor } from '@/features/kitchen/components/ProductKitchenEditor';
import { Panel } from '@/components/ui/Controls';
import { money } from '@/lib/format';
import { menuPhotoSrc } from '@/features/page-builder/utils/restaurant-widget-preview';

const publicOrigin =
  process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || 'http://127.0.0.1:5175';
/** Las rutas (/platillos/…) viven en la web pública, no en Gestión. */
const photoSrc = (url?: string) => {
  const photo = menuPhotoSrc(url);
  return photo?.startsWith('/') ? publicOrigin + photo : photo;
};
export function ProductsScreen({ c }: { c: Workspace }) {
  const [optionsProduct, setOptionsProduct] = useState<Product | null>(null);
  const [kitchenProduct, setKitchenProduct] = useState<{
    product: Product;
    base: string;
    userId: string;
  } | null>(null);
  return (
    <>
      {kitchenProduct?.base === c.base &&
        kitchenProduct.userId === c.session?.user.id && (
          <ProductKitchenEditor
            key={c.base + kitchenProduct.product.id}
            c={c}
            product={kitchenProduct.product}
            close={() => setKitchenProduct(null)}
          />
        )}
      {optionsProduct && (
        <ProductOptionsEditor
          c={c}
          product={optionsProduct}
          close={() => setOptionsProduct(null)}
        />
      )}
      <Panel
        title="Productos"
        actions={
          <button
            className="header-control header-primary"
            aria-label="+ Producto"
            onClick={() => c.setModal({ kind: 'product' })}
          >
            <Plus className="size-4" aria-hidden="true" /> Producto
          </button>
        }
      >
        <div className="list">
          {c.data.products?.map((p) => (
            <article className="list-row" key={p.id}>
              <div className="flex items-center gap-3">
                {photoSrc(p.imageUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element -- URL libre del restaurante
                  <img
                    src={photoSrc(p.imageUrl)!}
                    alt=""
                    className="size-12 flex-none rounded-lg object-cover"
                    loading="lazy"
                  />
                )}
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {p.category} · {money(p.priceCents)} ·{' '}
                    {p.active ? 'Disponible' : 'Oculto'}
                  </small>
                </div>
              </div>
              <div className="actions flex-wrap">
                <button
                  className="header-control"
                  disabled={c.busy || c.offline}
                  onClick={() =>
                    setKitchenProduct({
                      product: p,
                      base: c.base,
                      userId: c.session!.user.id,
                    })
                  }
                >
                  Ficha de Cocina
                </button>
                <button
                  className="header-control"
                  disabled={c.busy}
                  onClick={() => setOptionsProduct(p)}
                >
                  Variantes y extras
                </button>
                <button
                  onClick={() => c.setModal({ kind: 'product', product: p })}
                >
                  Editar
                </button>
                <button
                  className="header-control"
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
      <InventoryPanel c={c} />
    </>
  );
}
