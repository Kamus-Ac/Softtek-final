'use client';
import { useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import type { FloorTable } from '../types';
import { labels, manager } from '@/config/navigation';
import { FloorPlanPanel } from './FloorPlanPanel';
import { FloorServiceBoard } from './FloorServiceBoard';
import { useFloorState } from '../hooks/use-floor-state';
import { serviceQueue } from '../service-signals';
import { elapsed } from '../elapsed';
import { occupancy } from '../occupancy';
import { ServiceIcon } from './ServiceIcon';
import { useCameraTables } from '@/features/vision/hooks/use-camera-tables';
import { CameraFloorStrip } from '@/features/vision/components/CameraFloorStrip';
import { LoadingState, Notice } from '@/components/ui/Feedback';

export function FloorScreen({ c }: { c: Workspace }) {
  const snapshot = useFloorState(c);
  const camera = useCameraTables(c);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const rows = snapshot.state?.tables || c.data.tables || [];
  const threshold = c.restaurant?.thresholdSeconds || 120;
  const ranked = serviceQueue(rows, snapshot.now, threshold);
  const stale =
    c.offline ||
    !!snapshot.error ||
    snapshot.loading ||
    snapshot.expired ||
    !snapshot.state;
  // Una recarga normal conserva el último estado: se pausan las acciones, pero
  // no se muestra el aviso para que el contenido no salte bajo el cursor.
  const refreshing =
    snapshot.loading &&
    !!snapshot.state &&
    !c.offline &&
    !snapshot.error &&
    !snapshot.expired;
  const tasks = ranked.filter((row) => row.signal.priority <= 5);
  const nextId = !stale ? tasks[0]?.table.id : undefined;
  const visible = ranked.filter(({ table, signal }) => {
    const op = table as Partial<FloorTable>;
    const match = (table.label + ' ' + (op.assignedWaiterName || ''))
      .toLocaleLowerCase('es')
      .includes(query.toLocaleLowerCase('es'));
    return (
      match &&
      (filter === 'all' ||
        (filter === 'tasks' && signal.priority <= 5) ||
        (filter === 'ready' && signal.kind === 'ready') ||
        (filter === 'mine' && op.assignedWaiterId === c.session!.user.id) ||
        (filter === 'dining' &&
          ['dining', 'finishing', 'served'].includes(signal.kind)))
    );
  });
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
    <div className="floor-operations">
      <section className="floor-intro">
        <h2>Servicio del salón</h2>
        <div className="actions">
          {manager(c.session!.user.role) && (
            <button
              className="floor-primary floor-icon-button"
              aria-label="+ Mesa"
              disabled={c.offline}
              onClick={() => c.setModal({ kind: 'table' })}
            >
              <Plus aria-hidden="true" /> Mesa
            </button>
          )}
          <button
            className="floor-secondary floor-icon-button"
            onClick={c.refresh}
            disabled={snapshot.loading}
          >
            <RefreshCw aria-hidden="true" /> Actualizar
          </button>
        </div>
      </section>
      <div className="floor-overview" aria-label="Indicadores de servicio">
        {[
          [
            'urgent',
            'Primera atención',
            ranked.filter((row) =>
              ['urgent', 'welcome'].includes(row.signal.kind),
            ).length,
          ],
          [
            'ready',
            'Listos para llevar',
            ranked.filter((row) => row.signal.kind === 'ready').length,
          ],
          [
            'pending',
            'Con pedidos en cocina',
            ranked.filter((row) => row.signal.pending.length > 0).length,
          ],
          [
            'dining',
            'Comiendo / terminando',
            ranked.filter((row) =>
              ['dining', 'finishing'].includes(
                (row.table as FloorTable).activeVisit?.meal?.phase || '',
              ),
            ).length,
          ],
        ].map(([kind, label, count]) => (
          <div className={'floor-stat signal-' + kind} key={kind}>
            <ServiceIcon kind={String(kind)} />
            <div>
              <span>{label}</span>
              <strong>{snapshot.state ? count : '—'}</strong>
            </div>
          </div>
        ))}
      </div>
      {(c.offline || snapshot.error) && (
        <Notice
          tone="warning"
          title={
            c.offline
              ? 'Mesas en modo de consulta'
              : 'Los datos de servicio no están al día'
          }
        >
          {c.offline
            ? 'Sin conexión: último plano guardado. Las acciones requieren conexión.'
            : 'No se pudieron actualizar fechas y comensales. Se conservan datos anteriores y las sugerencias rápidas están pausadas.'}
        </Notice>
      )}
      <div className="floor-command-center">
        <FloorServiceBoard
          c={c}
          rows={
            ranked as {
              table: FloorTable;
              signal: ReturnType<typeof serviceQueue>[number]['signal'];
            }[]
          }
          now={snapshot.now}
          stale={stale}
          refreshing={refreshing}
          onSelect={openTable}
        />
        <section className="floor-map-card" aria-label="Plano de mesas">
          <div className="floor-map-title">
            <h2>Plano de mesas</h2>
            {stale && <span className="floor-soft-badge">Verificar datos</span>}
          </div>
          <FloorPlanPanel
            c={c}
            onSelect={openTable}
            operations={snapshot.state}
            now={snapshot.now}
            thresholdSeconds={threshold}
            stale={stale}
            recommendedId={nextId}
          />
          <div
            className="floor-service-legend"
            aria-label="Leyenda de servicio"
          >
            {[
              ['urgent', 'Atender primero'],
              ['ready', 'Listo para llevar'],
              ['pending', 'En cocina / falta entregar'],
              ['dining', 'Comiendo · confirmado'],
              ['finishing', 'Terminando · confirmado'],
              ['bill', 'Cuenta'],
              ['reserved', 'Reserva próxima'],
            ].map(([kind, label]) => (
              <span className={'signal-' + kind} key={kind}>
                <ServiceIcon kind={kind} /> {label}
              </span>
            ))}
          </div>
          <CameraFloorStrip camera={camera} onSelect={openTable} />
          <p className="floor-help">
            Selecciona una mesa para ver su ficha de servicio.
          </p>
        </section>
      </div>
      <section
        className="floor-list-section"
        aria-label="Gestión rápida de mesas"
      >
        <div className="floor-list-header">
          <h2>Listado de mesas</h2>
          <div className="floor-filters">
            <label>
              Buscar mesa o responsable
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ej. Mesa 3 o Alex"
              />
            </label>
            <label>
              Mostrar
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">Todas las mesas</option>
                <option value="tasks">Con pendientes</option>
                <option value="ready">Listas para llevar</option>
                <option value="mine">Mis mesas</option>
                <option value="dining">Servicio de comida</option>
              </select>
            </label>
          </div>
        </div>
        <div className="tables" aria-label="Lista accesible de mesas">
          {visible.map(({ table, signal }) => {
            const operation = snapshot.state?.tables.find(
              (row) => row.id === table.id,
            );
            const visit = operation?.activeVisit;
            const state = occupancy(table, operation);
            return (
              <button
                id={'entity-' + table.id}
                className={
                  'table ' +
                  table.status +
                  ' signal-' +
                  signal.kind +
                  ' occupancy-' +
                  state.kind +
                  (c.targetId === table.id ? ' focused-entity' : '') +
                  (nextId === table.id ? ' is-next' : '')
                }
                key={table.id}
                data-action="table-detail"
                data-id={table.id}
                disabled={c.offline || c.busy}
                onClick={() => openTable(table.id)}
              >
                <span className="floor-table-name">
                  {table.label}
                  {nextId === table.id && (
                    <span className="floor-next-tag">Siguiente</span>
                  )}
                </span>
                <strong className="floor-signal-badge">
                  <ServiceIcon kind={signal.kind} /> {signal.label}
                </strong>
                <span className="floor-table-state">
                  <span
                    className="floor-occupancy-dot"
                    style={{ background: state.color }}
                    aria-hidden="true"
                  />
                  {state.kind === 'occupied' && table.status !== 'occupied'
                    ? state.label +
                      ' · ' +
                      (labels[table.status] || table.status)
                    : state.label}
                </span>
                <span className="floor-table-detail">{signal.detail}</span>
                {operation?.availability &&
                  operation.availability !== 'ready' && (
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
                    <span>
                      Comensales: {visit?.guestCount ?? 'desconocido'}
                    </span>
                  </span>
                )}
                <span className="floor-table-open">Ver mesa y acciones</span>
              </button>
            );
          })}
        </div>
        {!snapshot.state &&
        !c.data.tables &&
        (c.loading || snapshot.loading) &&
        !c.offline &&
        !c.loadError ? (
          <LoadingState
            title="Consultando el listado de mesas"
            description="Estamos recuperando la ocupación y el estado del servicio."
            shape="cards"
          />
        ) : (
          !visible.length && (
            <Notice
              title={
                rows.length
                  ? 'Ninguna mesa coincide con los filtros'
                  : c.offline || c.loadError || snapshot.error
                    ? 'Listado de mesas no disponible'
                    : 'Aún no hay mesas registradas'
              }
            >
              {rows.length
                ? 'Prueba otro filtro o busca por nombre de mesa.'
                : c.offline || c.loadError || snapshot.error
                  ? 'Cuando haya conexión, pulsa Actualizar para recuperar el listado.'
                  : 'La gerencia puede registrar una mesa con el botón + Mesa.'}
            </Notice>
          )
        )}
      </section>
    </div>
  );
}
