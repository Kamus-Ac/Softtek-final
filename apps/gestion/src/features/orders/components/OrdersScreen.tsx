import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import { Panel, Status } from '@/components/ui/Controls';
import { kitchen, service } from '@/config/navigation';
import { money, dateTime } from '@/lib/format';
import { OrderHistory } from './OrderHistory';
import { OrderDocuments } from './OrderDocuments';
import { OrderAccounts } from './OrderAccounts';
import { hasPreparationsToServe, isClosedOrder } from '../order-status';
import { CancelOrder } from './CancelOrder';
import { KitchenBoard } from '@/features/kitchen/components/KitchenBoard';
import { OrderProduction } from '@/features/kitchen/components/OrderProduction';
import { ProductionProvider } from '@/features/kitchen/components/ProductionActions';
import {
  KitchenClockProvider,
  KitchenClockInfo,
} from '@/features/kitchen/components/KitchenTime';

const orderFilters = [
  { id: 'all', label: 'Todos', match: () => true },
  {
    id: 'active',
    label: 'En curso',
    match: (order: Order) => !isClosedOrder(order),
  },
  { id: 'ready', label: 'Para entregar', match: hasPreparationsToServe },
  { id: 'closed', label: 'Cerrados', match: isClosedOrder },
] as const;

const normalize = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

function OrdersList({
  c,
  renderOrder,
}: {
  c: Workspace;
  renderOrder: (order: Order) => ReactNode;
}) {
  const [filter, setFilter] =
    useState<(typeof orderFilters)[number]['id']>('all');
  const [query, setQuery] = useState('');
  const orders = c.data.orders;
  const total = orders?.length ?? 0;
  const status = orderFilters.find((option) => option.id === filter)!;
  const term = normalize(query.trim());
  const matches = orders?.filter(
    (order) =>
      status.match(order) &&
      (!term ||
        normalize(
          [
            order.tableLabel,
            order.id,
            order.item,
            ...(order.items?.map((line) => line.name) ?? []),
          ].join(' '),
        ).includes(term)),
  );

  return (
    <Panel title="Pedidos">
      <div className="mb-3 grid gap-3 rounded-xl bg-subtle p-3 sm:p-4">
        <div
          role="group"
          aria-label="Filtrar pedidos por estado"
          className="flex flex-wrap gap-1.5"
        >
          {orderFilters.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={option.id === filter}
              className="header-control min-h-11 bg-panel aria-pressed:bg-primary-fill aria-pressed:text-white"
              onClick={() => setFilter(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className="text-sm font-medium">
          Buscar pedidos
          <span className="relative block min-w-0">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              type="search"
              className="w-full min-w-0 pl-9!"
              placeholder="Mesa, platillo o referencia"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </span>
        </label>
        {matches && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="m-0 text-sm text-muted">
              {matches.length} de {total} {total === 1 ? 'pedido' : 'pedidos'}
            </p>
            {(filter !== 'all' || query) && (
              <button
                type="button"
                className="header-control bg-panel"
                onClick={() => {
                  setFilter('all');
                  setQuery('');
                }}
              >
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </div>
      <KitchenClockInfo offline={c.offline} />
      {matches?.map(renderOrder)}
      {matches?.length === 0 && (
        <p className="empty">
          {total
            ? 'No hay pedidos que coincidan con los filtros.'
            : 'No hay pedidos registrados.'}
        </p>
      )}
      {!orders && !c.loading && (
        <p className="empty">No se han podido consultar los pedidos.</p>
      )}
    </Panel>
  );
}

export function OrdersScreen({ c }: { c: Workspace }) {
  return (
    <ProductionProvider key={c.base + '/' + c.session!.user.id} c={c}>
      <KitchenClockProvider c={c}>
        <OrdersContent c={c} />
      </KitchenClockProvider>
    </ProductionProvider>
  );
}
function OrdersContent({ c }: { c: Workspace }) {
  const role = c.session!.user.role;
  const transition = (order: Order, status: string) =>
    void c.run(async () => {
      try {
        await c.mutate('/orders/' + order.id, 'PATCH', {
          status,
          expectedRevision: order.revision ?? 0,
        });
      } catch (error) {
        c.refresh();
        throw error;
      }
    });
  const card = (o: Order) => (
    <article
      id={'entity-' + o.id}
      tabIndex={-1}
      className={'order-card' + (c.targetId === o.id ? ' focused-entity' : '')}
      key={o.id}
    >
      <div className="row">
        <div>
          <strong>{o.tableLabel}</strong>
          <small className="ml-2">#{o.id.slice(0, 8)}</small>
        </div>
        <Status value={o.status} />
      </div>
      {o.items?.length ? (
        <ul className="order-line-brief">
          {o.items.map((line) => (
            <li key={line.id}>
              <strong>
                {line.name} × {line.quantity}
              </strong>
              {!!line.choices.length && (
                <span>
                  {line.choices.map((choice) => choice.name).join(' · ')}
                </span>
              )}
              {!!line.notes && <span>Nota: {line.notes}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p>{o.item}</p>
      )}
      <small>
        {o.notes && o.notes + ' · '}
        {dateTime(o.createdAt)}
      </small>
      <p>{money(o.totalCents)}</p>
      <small>
        Revisión {o.revision ?? 0} · actualizado{' '}
        {dateTime(o.updatedAt || o.createdAt)}
      </small>
      <div className="actions">
        {kitchen(role) && o.status === 'new' && (
          <button
            className="action-primary"
            disabled={c.busy}
            onClick={() => transition(o, 'preparing')}
          >
            Preparar
          </button>
        )}
        {kitchen(role) && o.status === 'preparing' && (
          <button
            className="action-success"
            disabled={c.busy}
            onClick={() => transition(o, 'ready')}
          >
            Listo para entregar
          </button>
        )}
        {service(role) && o.status === 'ready' && (
          <button
            className="action-success"
            disabled={c.busy}
            onClick={() => transition(o, 'served')}
          >
            Marcar entregado
          </button>
        )}
        {service(role) && ['new', 'preparing'].includes(o.status) && (
          <CancelOrder c={c} order={o} />
        )}
      </div>
      <OrderProduction c={c} order={o} />
      <OrderAccounts c={c} order={o} />
      <OrderDocuments c={c} order={o} />
      <OrderHistory c={c} orderId={o.id} revision={o.revision ?? 0} />
    </article>
  );
  if (c.tab === 'kitchen')
    return <KitchenBoard c={c} transition={transition} />;
  return <OrdersList key={c.targetId ?? ''} c={c} renderOrder={card} />;
}
