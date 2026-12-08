'use client';
import { useEffect, useState } from 'react';
import { kitchen, service, manager } from '@/config/navigation';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order, ProductionLine } from '@/types/domain';
import { dateTime, errorMessage } from '@/lib/format';
import { useProductionActions } from './ProductionActions';
import { ProductionTimes } from './KitchenTime';

type Audit = {
  id: string;
  orderRevision: number;
  actorName: string;
  action: string;
  quantity: number;
  reason: string;
  occurredAt: string;
  before: ProductionLine;
  after: ProductionLine;
};
export function OrderProduction({
  c,
  order,
  stationFilter = '',
}: {
  c: Workspace;
  order: Order;
  stationFilter?: string;
}) {
  const [historyOpen, setHistoryOpen] = useState(false),
    [events, setEvents] = useState<Audit[] | null>(null),
    [historyError, setHistoryError] = useState('');
  const actions = useProductionActions();
  const api = c.api,
    base = c.base,
    oid = order.id,
    revision = order.revision;
  useEffect(() => {
    if (!historyOpen) return;
    const controller = new AbortController();
    let active = true;
    void api
      .request<Audit[]>(base + '/orders/' + oid + '/production-history', {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      })
      .then((value) => {
        if (active) {
          setEvents(value);
          setHistoryError('');
        }
      })
      .catch((err) => {
        if (active) setHistoryError(errorMessage(err));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [api, base, oid, revision, historyOpen]);
  const production = order.production;
  if (!production) return null;
  const role = c.session!.user.role,
    closed = ['paid', 'cancelled'].includes(order.status);
  const paused =
    closed || actions.busy || c.offline || c.busy || c.loading || !!c.error;
  const lines = production.lines.filter(
    (line) =>
      !stationFilter || (line.stationLabel || 'Sin estación') === stationFilter,
  );
  return (
    <section
      className="production-tracker"
      aria-label="Preparación por unidades"
    >
      <p>
        <strong>Unidades vendidas: {production.soldQuantity}</strong> ·
        preparaciones de platillo y extras: {production.quantity}
      </p>
      <p>
        Listas para entregar: <strong>{production.ready}</strong> · entregadas:{' '}
        {production.served} de {production.quantity} preparaciones.
      </p>
      {production.hasLegacyOptions && (
        <p role="note">
          En este pedido anterior, las opciones se preparan junto al platillo.
          No hay un desglose separado de extras.
        </p>
      )}
      <ul className="production-lines">
        {lines.map((line) => (
          <li
            key={line.itemId + '/' + line.componentId}
            data-component={line.componentId}
          >
            <h5>
              {line.componentKind === 'extra' ? 'Extra: ' : 'Platillo: '}
              {line.componentName}
            </h5>
            <p>
              Estación actual:{' '}
              <strong>{line.stationLabel || 'Sin estación'}</strong>
            </p>
            <ProductionTimes order={order} line={line} />
            <dl className="production-counts">
              <div>
                <dt>Pendientes</dt>
                <dd>{line.pending}</dd>
              </div>
              <div>
                <dt>Preparando</dt>
                <dd>{line.preparing}</dd>
              </div>
              <div>
                <dt>Listas</dt>
                <dd>{line.ready}</dd>
              </div>
              <div>
                <dt>Entregadas</dt>
                <dd>{line.served}</dd>
              </div>
            </dl>
            <div className="production-actions">
              {kitchen(role) && line.pending > 0 && (
                <button
                  className="action-primary"
                  disabled={paused}
                  onClick={(event) =>
                    actions.open(order, 'prepare', line, event.currentTarget)
                  }
                >
                  Preparar unidades
                </button>
              )}
              {kitchen(role) && line.preparing > 0 && (
                <button
                  className="action-success"
                  disabled={paused}
                  onClick={(event) =>
                    actions.open(order, 'ready', line, event.currentTarget)
                  }
                >
                  Marcar unidades listas
                </button>
              )}
              {service(role) && line.ready > 0 && (
                <button
                  className="action-success"
                  disabled={paused}
                  onClick={(event) =>
                    actions.open(order, 'serve', line, event.currentTarget)
                  }
                >
                  Entregar unidades
                </button>
              )}
              {kitchen(role) && line.served < line.quantity && (
                <button
                  className="secondary"
                  disabled={paused}
                  onClick={(event) =>
                    actions.open(order, 'station', line, event.currentTarget)
                  }
                >
                  Cambiar estación
                </button>
              )}
              {manager(role) &&
                !closed &&
                order.visitId &&
                line.preparing + line.ready + line.served > 0 && (
                  <button
                    className="secondary"
                    disabled={paused}
                    onClick={(event) =>
                      actions.open(order, 'recover', line, event.currentTarget)
                    }
                  >
                    Corregir registro
                  </button>
                )}
            </div>
          </li>
        ))}
      </ul>
      <details onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
        <summary>Historial de preparaciones</summary>
        {historyError && <p role="alert">{historyError}</p>}
        {events === null && !historyError && (
          <p role="status">Consultando movimientos…</p>
        )}
        {events?.length === 0 && (
          <p>
            Sin movimientos por unidad registrados. El estado previo proviene
            del pedido completo.
          </p>
        )}
        <ol className="production-history">
          {events?.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.actorName}</strong> · {dateTime(entry.occurredAt)}{' '}
              CDMX · revisión {entry.orderRevision}
              <p>
                {entry.after.componentName} · {entry.reason}
              </p>
              <p>
                Antes: {entry.before.pending} pendientes,{' '}
                {entry.before.preparing} preparando, {entry.before.ready}{' '}
                listas, {entry.before.served} entregadas ·{' '}
                {entry.before.stationLabel || 'Sin estación'}
              </p>
              <p>
                Después: {entry.after.pending} pendientes,{' '}
                {entry.after.preparing} preparando, {entry.after.ready} listas,{' '}
                {entry.after.served} entregadas ·{' '}
                {entry.after.stationLabel || 'Sin estación'}
              </p>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
