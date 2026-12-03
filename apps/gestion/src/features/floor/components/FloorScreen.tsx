import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import { Panel } from '@/components/ui/Controls';
import { labels, manager } from '@/config/navigation';
import { FloorPlanPanel } from './FloorPlanPanel';
import { useFloorState } from '../hooks/use-floor-state';
import { elapsed } from '../elapsed';
export function FloorScreen({ c }: { c: Workspace }) {
  const snapshot = useFloorState(c);
  const rows = snapshot.state?.tables || c.data.tables || [];
  const openTable = (id: string) =>
    void c.run(async () => {
      const table = rows.find((row) => row.id === id);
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
      <FloorPlanPanel
        c={c}
        onSelect={openTable}
        operations={snapshot.state}
        now={snapshot.now}
      />
      {snapshot.error && (
        <p className="note">
          No se pudieron actualizar fechas y comensales. Los datos anteriores,
          si existen, conservan su origen; los contadores son estimaciones desde
          la última consulta.
        </p>
      )}
      <div className="tables" aria-label="Lista accesible de mesas">
        {rows.map((table) => {
          const operation = snapshot.state?.tables.find(
            (row) => row.id === table.id,
          );
          const visit = operation?.activeVisit;
          return (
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
              {operation?.availability !== 'ready' &&
                operation?.availability && (
                  <span className="table-availability">
                    {operation.availability === 'cleaning'
                      ? 'En limpieza'
                      : 'Bloqueada'}{' '}
                    · {operation.reason}
                  </span>
                )}
              {operation?.assignedWaiterName && (
                <span className="floor-help">
                  Mesero: {operation.assignedWaiterName}
                </span>
              )}
              <small>Capacidad: {table.seats} personas</small>
              {table.status !== 'free' && (
                <span className="table-timers">
                  <span>
                    En mesa:{' '}
                    {elapsed(
                      visit?.openedAt || operation?.occupiedAt,
                      snapshot.now,
                    )}
                  </span>
                  <span>
                    Espera:{' '}
                    {elapsed(
                      visit?.firstServiceAt
                        ? operation?.lastServiceAt
                        : visit?.openedAt,
                      snapshot.now,
                    )}
                  </span>
                  <span>Comensales: {visit?.guestCount ?? 'desconocido'}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
