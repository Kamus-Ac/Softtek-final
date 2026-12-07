'use client';
import { useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import type { FloorTable } from '../types';
import { labels, manager } from '@/config/navigation';
import { FloorPlanPanel } from './FloorPlanPanel';
import { FloorServiceBoard } from './FloorServiceBoard';
import { useFloorState } from '../hooks/use-floor-state';
import { serviceQueue } from '../service-signals';
import { elapsed } from '../elapsed';
import { DashboardIcon } from '@/features/dashboard/components/DashboardIcon';
import { useCameraTables } from '@/features/vision/hooks/use-camera-tables';
import { CameraFloorStrip } from '@/features/vision/components/CameraFloorStrip';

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
        <div>
          <span className="floor-eyebrow">SERVICIO A SIMPLE VISTA</span>
          <h2>El salón te dice qué sigue.</h2>
          <p>
            Prioriza, lleva el pedido y vuelve al servicio. Sin recorrer
            pantallas para encontrar el siguiente pendiente.
          </p>
        </div>
        <div className="actions">
          {manager(c.session!.user.role) && (
            <button
              className="floor-secondary"
              disabled={c.offline}
              onClick={() => c.setModal({ kind: 'table' })}
            >
              + Mesa
            </button>
          )}
          <button
            className="floor-primary"
            onClick={c.refresh}
            disabled={snapshot.loading}
          >
            Actualizar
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
            'alerts',
          ],
          [
            'ready',
            'Listos para llevar',
            ranked.filter((row) => row.signal.kind === 'ready').length,
            'orders',
          ],
          [
            'pending',
            'Con pedidos en cocina',
            ranked.filter((row) => row.signal.pending.length > 0).length,
            'service',
          ],
          [
            'dining',
            'Comiendo / terminando',
            ranked.filter((row) =>
              ['dining', 'finishing'].includes(
                (row.table as FloorTable).activeVisit?.meal?.phase || '',
              ),
            ).length,
            'occupancy',
          ],
        ].map(([kind, label, count, icon]) => (
          <div className={'floor-stat signal-' + kind} key={String(kind)}>
            <DashboardIcon name={String(icon)} />
            <div>
              <span>{label}</span>
              <strong>{snapshot.state ? count : '—'}</strong>
            </div>
          </div>
        ))}
      </div>
      {(c.offline || snapshot.error) && (
        <p className="floor-stale" role="status">
          {c.offline
            ? 'Sin conexión: último plano guardado. Las acciones requieren conexión.'
            : 'No se pudieron actualizar fechas y comensales. Se conservan datos anteriores y las sugerencias rápidas están pausadas.'}
        </p>
      )}
      <div className="floor-command-center">
        <section className="floor-map-card" aria-label="Plano de mesas">
          <div className="floor-map-title">
            <div>
              <span className="floor-eyebrow">TU SALÓN EN VIVO</span>
              <h2>Plano de mesas</h2>
            </div>
            <span className="floor-soft-badge">
              {stale ? 'Verificar datos' : 'Conectado a registros'}
            </span>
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
            <span className="signal-urgent">! Atender primero</span>
            <span className="signal-ready">✓ Listo para llevar</span>
            <span className="signal-pending">… En cocina / falta entregar</span>
            <span className="signal-dining">Comiendo · confirmado</span>
            <span className="signal-finishing">Terminando · confirmado</span>
            <span className="signal-bill">Cuenta</span>
          </div>
          <CameraFloorStrip camera={camera} onSelect={openTable} />
          <p className="floor-help">
            Las señales del plano usan registros operativos y observaciones del
            personal; la franja «Según la cámara» muestra lo que detecta la
            visión. Al tocar una mesa abres su ficha.
          </p>
        </section>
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
          onSelect={openTable}
        />
      </div>
      <section
        className="floor-list-section"
        aria-label="Gestión rápida de mesas"
      >
        <div className="floor-list-header">
          <div>
            <span className="floor-eyebrow">TODAS LAS MESAS</span>
            <h2>Encuentra y actúa</h2>
          </div>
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
            return (
              <button
                id={'entity-' + table.id}
                className={
                  'table ' +
                  table.status +
                  ' signal-' +
                  signal.kind +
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
                <strong className="floor-signal-badge">{signal.label}</strong>
                <span className="floor-table-state">
                  {labels[table.status]}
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
        {!visible.length && (
          <p className="floor-help" role="status">
            {rows.length
              ? 'Ninguna mesa coincide. Prueba otro filtro.'
              : 'No hay mesas disponibles para mostrar.'}
          </p>
        )}
      </section>
    </div>
  );
}
