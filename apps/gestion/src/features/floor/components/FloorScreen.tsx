import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import { Panel } from '@/components/ui/Controls';
import { labels, manager } from '@/config/navigation';
import { FloorPlanPanel } from './FloorPlanPanel';
export function FloorScreen({ c }: { c: Workspace }) {
  const openTable = (id: string) =>
    void c.run(async () => {
      const table = c.data.tables?.find((row) => row.id === id);
      if (!table || c.offline) return;
      const orders = await c.api.request<Order[]>(c.base + '/orders');
      c.setModal({
        kind: 'table-detail',
        table,
        orders: orders.filter(
          (order) =>
            order.tableId === id &&
            !['paid', 'cancelled'].includes(order.status),
        ),
      });
    });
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
      <FloorPlanPanel c={c} onSelect={openTable} />
      <div className="tables" aria-label="Lista accesible de mesas">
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
            onClick={() => openTable(table.id)}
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
