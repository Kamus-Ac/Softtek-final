import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import { Panel } from '@/components/ui/Controls';
import { labels, manager } from '@/config/navigation';
export function FloorScreen({ c }: { c: Workspace }) {
  return (
    <Panel
      title="Plano de mesas"
      actions={
        <>
          {manager(c.session!.user.role) && (
            <button
              disabled={c.offline}
              onClick={() => c.setModal({ kind: 'table' })}
            >
              + Mesa
            </button>
          )}
          <button onClick={c.refresh}>Actualizar</button>
        </>
      }
    >
      {c.offline && (
        <p className="note">
          Sin conexión: último plano guardado. Las acciones requieren conexión.
        </p>
      )}
      <div className="tables">
        {c.data.tables?.map((table) => (
          <button
            id={'entity-' + table.id}
            className={
              'table ' +
              table.status +
              (c.targetId === table.id ? ' focused-entity' : '')
            }
            key={table.id}
            data-action="table-detail"
            data-id={table.id}
            disabled={c.offline || c.busy}
            onClick={() =>
              void c.run(async () => {
                const orders = await c.api.request<Order[]>(c.base + '/orders');
                c.setModal({
                  kind: 'table-detail',
                  table,
                  orders: orders.filter(
                    (o) =>
                      o.tableId === table.id &&
                      !['paid', 'cancelled'].includes(o.status),
                  ),
                });
              })
            }
          >
            <span>{table.label}</span>
            <strong>{labels[table.status]}</strong>
            <small>{table.seats} personas</small>
          </button>
        ))}
      </div>
    </Panel>
  );
}
