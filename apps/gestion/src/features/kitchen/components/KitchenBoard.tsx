'use client';
import { useId, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order, OrderItem } from '@/types/domain';
import { kitchen, service, manager } from '@/config/navigation';
import { dateTime } from '@/lib/format';
import { OrderHistory } from '@/features/orders/components/OrderHistory';
import { OrderDocuments } from '@/features/orders/components/OrderDocuments';
import { CancelOrder } from '@/features/orders/components/CancelOrder';
import { OrderProduction } from './OrderProduction';
import { KitchenClockInfo, TicketAge } from './KitchenTime';
import { KitchenSound } from './KitchenSound';
import { useCameraTables } from '@/features/vision/hooks/use-camera-tables';
import {
  CameraKitchenNotice,
  CameraTicketBadge,
} from '@/features/vision/components/CameraFloorStrip';

const lanes = [
  ['new', 'Pendientes'],
  ['preparing', 'En preparación'],
  ['ready', 'Listos'],
] as const;

export function KitchenBoard({
  c,
  transition,
}: {
  c: Workspace;
  transition: (order: Order, status: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [station, setStation] = useState('');
  const filterId = useId();
  const camera = useCameraTables(c);
  const role = c.session!.user.role;
  const orders = (c.data.orders || [])
    .filter((order) => ['new', 'preparing', 'ready'].includes(order.status))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const stations = [
    ...new Set([
      ...orders.flatMap((order) =>
        order.production
          ? order.production.lines.map(
              (line) => line.stationLabel || 'Sin estación',
            )
          : (order.items || []).map(
              (line) => line.kitchen?.stationLabel || 'Sin estación',
            ),
      ),
      ...(station ? [station] : []),
    ]),
  ].sort();
  const matches = (order: Order) => {
    const text = [
      order.tableLabel,
      order.notes,
      order.item,
      ...(order.items || []).flatMap((line) => [
        line.name,
        line.notes,
        ...line.choices.map((choice) => choice.name),
      ]),
    ]
      .join(' ')
      .toLocaleLowerCase('es');
    return (
      text.includes(query.trim().toLocaleLowerCase('es')) &&
      (!station ||
        (order.production
          ? order.production.lines.some(
              (line) => (line.stationLabel || 'Sin estación') === station,
            )
          : (order.items || []).some(
              (line) =>
                (line.kitchen?.stationLabel || 'Sin estación') === station,
            )))
    );
  };
  const paused = c.busy || c.offline || !!c.error || c.loading;
  const stationStatus = (order: Order) => {
    if (!station || !order.production) return order.status;
    const lines = order.production.lines.filter(
      (line) => (line.stationLabel || 'Sin estación') === station,
    );
    if (!lines.length) return null;
    const remaining = lines.reduce(
      (sum, line) => sum + line.pending + line.preparing + line.ready,
      0,
    );
    if (!remaining) return null;
    if (lines.every((line) => line.pending + line.preparing === 0))
      return 'ready';
    if (lines.some((line) => line.preparing + line.ready + line.served > 0))
      return 'preparing';
    return 'new';
  };
  const currentStation = (order: Order, item: OrderItem) => {
    const saved = order.production?.lines.find(
      (line) => line.itemId === item.id && line.componentId === 'base',
    );
    return (
      (saved ? saved.stationLabel : item.kitchen?.stationLabel) ||
      'Sin estación'
    );
  };
  return (
    <section className="kitchen-screen" aria-label="Tablero de Cocina">
      <div className="panel-head">
        <h2>Tickets de preparación</h2>
        <button
          className="header-control"
          disabled={c.loading || c.offline}
          onClick={c.refresh}
        >
          Actualizar Cocina
        </button>
      </div>
      <CameraKitchenNotice camera={camera} />
      <div className="kitchen-filters">
        <KitchenClockInfo offline={c.offline} />
        <div className="kitchen-filter-field">
          <label htmlFor={filterId + '-query'}>
            Buscar mesa, platillo o nota
          </label>
          <input
            id={filterId + '-query'}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="kitchen-filter-field">
          <label htmlFor={filterId + '-station'}>Estación</label>
          <select
            id={filterId + '-station'}
            value={station}
            onChange={(event) => setStation(event.target.value)}
          >
            <option value="">Todas las estaciones</option>
            {stations.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
        {(query || station) && (
          <button
            className="secondary"
            onClick={() => {
              setQuery('');
              setStation('');
            }}
          >
            Limpiar filtros
          </button>
        )}
      </div>
      {c.offline && (
        <p role="note">
          Sin conexión. Los tickets consultados quedan en lectura.
        </p>
      )}
      {c.error && <p role="alert">No se pudo actualizar Cocina. {c.error}</p>}
      {c.loading && <p role="status">Actualizando tickets…</p>}
      <KitchenSound
        orders={c.data.orders}
        paused={c.offline || c.loading || !!c.error}
      />
      <p className="kitchen-scope">Tickets en orden de llegada.</p>
      <div className="kitchen-board">
        {lanes.map(([status, title]) => {
          const tickets = orders.filter(
            (order) => stationStatus(order) === status && matches(order),
          );
          return (
            <section
              className={'kitchen-lane kitchen-' + status}
              key={status}
              aria-label={title}
            >
              <h3>
                {title} <span>{tickets.length}</span>
              </h3>
              {!tickets.length && (
                <p className="kitchen-empty">
                  {query || station
                    ? 'Sin coincidencias en esta columna.'
                    : 'Sin tickets en esta columna.'}
                </p>
              )}
              {tickets.map((order) => (
                <article
                  className={
                    'order-card kitchen-ticket' +
                    (c.targetId === order.id ? ' focused-entity' : '')
                  }
                  id={'entity-' + order.id}
                  tabIndex={-1}
                  key={order.id}
                >
                  <header>
                    <h4>{order.tableLabel}</h4>
                    <CameraTicketBadge
                      camera={camera}
                      tableId={order.tableId}
                    />
                    <TicketAge order={order} />
                    <small>
                      Ticket {order.id.slice(0, 8)} · revisión{' '}
                      {order.revision ?? 0}
                    </small>
                    <small>Recibido: {dateTime(order.createdAt)} · CDMX</small>
                  </header>
                  {!!order.notes && (
                    <p className="kitchen-note">
                      <strong>Nota del pedido:</strong> {order.notes}
                    </p>
                  )}
                  {order.items?.length ? (
                    <ul className="kitchen-lines">
                      {order.items.map((line) => (
                        <li key={line.id}>
                          <div className="kitchen-line-title">
                            <strong>
                              {line.quantity} × {line.name}
                            </strong>
                            <span>{currentStation(order, line)}</span>
                          </div>
                          {!!line.choices.length && (
                            <p>
                              Opciones:{' '}
                              {line.choices
                                .map((choice) => choice.name)
                                .join(' · ')}
                            </p>
                          )}
                          {!!line.notes && (
                            <p className="kitchen-note">
                              <strong>Preparación:</strong> {line.notes}
                            </p>
                          )}
                          <p
                            className="kitchen-allergens"
                            data-listed={Boolean(
                              line.kitchen?.allergens?.length,
                            )}
                          >
                            <strong>Alérgenos declarados:</strong>{' '}
                            {line.kitchen?.allergens == null
                              ? 'Sin información del catálogo'
                              : line.kitchen.allergens.length
                                ? line.kitchen.allergens.join(', ')
                                : 'Declaración vacía del catálogo'}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{order.item} · Pedido anterior sin desglose.</p>
                  )}
                  <p className="kitchen-scope">
                    Declaración capturada al pedir. Revisar también notas y
                    opciones.
                  </p>
                  <div className="kitchen-ticket-actions">
                    {service(role) &&
                      !station &&
                      ['new', 'preparing'].includes(order.status) && (
                        <CancelOrder c={c} order={order} />
                      )}
                    {kitchen(role) && status === 'new' && (
                      <button
                        className="action-primary"
                        disabled={paused || !!station}
                        onClick={() => transition(order, 'preparing')}
                      >
                        Preparar
                      </button>
                    )}
                    {kitchen(role) && status === 'preparing' && (
                      <button
                        className="action-success"
                        disabled={paused || !!station}
                        onClick={() => transition(order, 'ready')}
                      >
                        Listo para entregar
                      </button>
                    )}
                    {service(role) && status === 'ready' && (
                      <button
                        className="action-success"
                        disabled={paused || !!station}
                        onClick={() => transition(order, 'served')}
                      >
                        Marcar entregado
                      </button>
                    )}
                  </div>
                  {station && (
                    <p className="kitchen-scope">
                      Con filtro de estación, usa las acciones por preparación.
                      Las acciones del pedido completo requieren mostrar todas
                      las estaciones.
                    </p>
                  )}
                  <OrderProduction
                    c={c}
                    order={order}
                    stationFilter={station}
                  />
                  <OrderHistory
                    c={c}
                    orderId={order.id}
                    revision={order.revision ?? 0}
                  />
                  <OrderDocuments c={c} order={order} />
                </article>
              ))}
            </section>
          );
        })}
      </div>
      {manager(role) &&
        (c.data.orders || []).some(
          (order) => order.status === 'served' && matches(order),
        ) && (
          <details className="kitchen-delivered">
            <summary>Revisar tickets entregados</summary>
            <p>
              Gerencia puede corregir un registro con motivo mientras la visita
              siga abierta. El historial conserva el estado anterior.
            </p>
            {(c.data.orders || [])
              .filter((order) => order.status === 'served' && matches(order))
              .map((order) => (
                <article
                  className="kitchen-delivered-ticket"
                  key={order.id}
                  id={'entity-' + order.id}
                  tabIndex={-1}
                >
                  <h3>
                    {order.tableLabel} · ticket {order.id.slice(0, 8)}
                  </h3>
                  <OrderProduction
                    c={c}
                    order={order}
                    stationFilter={station}
                  />
                </article>
              ))}
          </details>
        )}
    </section>
  );
}
