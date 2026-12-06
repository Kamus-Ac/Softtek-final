import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import { Panel, Status, Empty } from '@/components/ui/Controls';
import { kitchen, service } from '@/config/navigation';
import { money, dateTime } from '@/lib/format';
import { OrderHistory } from './OrderHistory';
import { OrderDocuments } from './OrderDocuments';
import { OrderAccounts } from './OrderAccounts';
import { CancelOrder } from './CancelOrder';
import { KitchenBoard } from '@/features/kitchen/components/KitchenBoard';
import { OrderProduction } from '@/features/kitchen/components/OrderProduction';
import { ProductionProvider } from '@/features/kitchen/components/ProductionActions';
import {
  KitchenClockProvider,
  KitchenClockInfo,
} from '@/features/kitchen/components/KitchenTime';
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
        <strong>{o.tableLabel}</strong>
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
        {o.notes} · {dateTime(o.createdAt)}
      </small>
      <p>{money(o.totalCents)}</p>
      <small>
        Revisión {o.revision ?? 0} · actualizado{' '}
        {dateTime(o.updatedAt || o.createdAt)}
      </small>
      <OrderHistory c={c} orderId={o.id} revision={o.revision ?? 0} />
      <OrderProduction c={c} order={o} />
      <OrderDocuments c={c} order={o} />
      <OrderAccounts c={c} order={o} />
      <div className="actions">
        {kitchen(role) && o.status === 'new' && (
          <button disabled={c.busy} onClick={() => transition(o, 'preparing')}>
            Preparar
          </button>
        )}
        {kitchen(role) && o.status === 'preparing' && (
          <button disabled={c.busy} onClick={() => transition(o, 'ready')}>
            Listo para entregar
          </button>
        )}
        {service(role) && o.status === 'ready' && (
          <button disabled={c.busy} onClick={() => transition(o, 'served')}>
            Marcar entregado
          </button>
        )}
        {service(role) && ['new', 'preparing'].includes(o.status) && (
          <CancelOrder c={c} order={o} />
        )}
      </div>
    </article>
  );
  const orders = c.data.orders || [];
  if (c.tab === 'kitchen')
    return <KitchenBoard c={c} transition={transition} />;
  return (
    <Panel
      title="Pedidos"
      actions={
        <>
          {service(role) && (
            <button onClick={() => void c.run(() => c.newOrder())}>
              + Pedido
            </button>
          )}
          <button onClick={c.refresh}>Actualizar</button>
        </>
      }
    >
      <KitchenClockInfo offline={c.offline} />
      {orders.map(card)}
      {!orders.length && <Empty />}
    </Panel>
  );
}
