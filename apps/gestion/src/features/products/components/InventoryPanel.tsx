'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { StockItem } from '@/types/domain';
import { Panel } from '@/components/ui/Controls';
import { errorMessage } from '@/lib/format';
import { LoadingState, Notice } from '@/components/ui/Feedback';

const statusLabel: Record<StockItem['status'], string> = {
  untracked: 'Sin control',
  ok: 'Con existencias',
  low: 'Por agotarse',
  sold_out: 'Agotado',
};

function StockRow({ c, item }: { c: Workspace; item: StockItem }) {
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [threshold, setThreshold] = useState(String(item.lowThreshold));
  const save = (tracked: boolean, nextQuantity = quantity) =>
    void c.run(async () => {
      await c.mutate('/inventory/' + item.productId, 'PUT', {
        tracked,
        quantity: Math.max(0, Math.trunc(Number(nextQuantity) || 0)),
        lowThreshold: Math.max(0, Math.trunc(Number(threshold) || 0)),
      });
    });
  return (
    <article
      className={'list-row stock-row stock-' + item.status}
      aria-label={item.name}
    >
      <div>
        <strong>{item.name}</strong>
        <small>
          {item.category} ·{' '}
          <span className="stock-status">{statusLabel[item.status]}</span>
          {!item.active && ' · Oculto en el menú'}
        </small>
      </div>
      <div className="actions stock-actions">
        <label>
          Existencias
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </label>
        <label>
          Aviso con
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
          />
        </label>
        {item.tracked ? (
          <>
            <button disabled={c.busy || c.offline} onClick={() => save(true)}>
              Guardar
            </button>
            <button disabled={c.busy || c.offline} onClick={() => save(false)}>
              Dejar sin control
            </button>
          </>
        ) : (
          <button disabled={c.busy || c.offline} onClick={() => save(true)}>
            Controlar existencias
          </button>
        )}
      </div>
    </article>
  );
}

export function InventoryPanel({ c }: { c: Workspace }) {
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [error, setError] = useState('');
  const { api, base, revision } = c;
  useEffect(() => {
    let alive = true;
    api
      .request<StockItem[]>(base + '/inventory')
      .then((next) => {
        if (!alive) return;
        setItems(next);
        setError('');
      })
      .catch((reason: unknown) => alive && setError(errorMessage(reason)));
    return () => {
      alive = false;
    };
  }, [api, base, revision]);
  const soldOut = items?.filter((item) => item.status === 'sold_out').length;
  const low = items?.filter((item) => item.status === 'low').length;
  return (
    <Panel title="Inventario">
      <p className="cash-close-meta">
        Cada pedido descuenta existencias y una cancelación las devuelve. Un
        producto agotado desaparece del pedido en Gestión y de la carta pública
        hasta que lo repongas.
        {items && ` Agotados: ${soldOut} · Por agotarse: ${low}.`}
      </p>
      {error && (
        <Notice
          tone="error"
          title="No se pudieron consultar las existencias"
          action={{ label: 'Reintentar inventario', onClick: c.refresh }}
        >
          {error}
          {items && ' Los niveles visibles corresponden a la última consulta.'}
        </Notice>
      )}
      {!items && !error && (
        <LoadingState
          title="Consultando existencias"
          description="Estamos revisando el stock disponible por producto."
          shape="list"
        />
      )}
      <div className="list">
        {items?.map((item) => (
          <StockRow
            key={item.productId + ':' + (item.updatedAt || '') + item.quantity}
            c={c}
            item={item}
          />
        ))}
      </div>
    </Panel>
  );
}
