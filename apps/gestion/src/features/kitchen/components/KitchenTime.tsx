'use client';
import { createContext, useContext, type ReactNode } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order, ProductionLine } from '@/types/domain';
import { dateTime } from '@/lib/format';
import { elapsed } from '@/features/floor/elapsed';
import { useKitchenClock } from '../hooks/use-kitchen-clock';

type Clock = ReturnType<typeof useKitchenClock>;
const Context = createContext<Clock>({
  now: null,
  lastSyncedAt: null,
  error: '',
});
export function KitchenClockProvider({
  c,
  children,
}: {
  c: Workspace;
  children: ReactNode;
}) {
  const clock = useKitchenClock(c);
  return <Context.Provider value={clock}>{children}</Context.Provider>;
}
export function KitchenClockInfo({ offline }: { offline: boolean }) {
  const clock = useContext(Context);
  return (
    <div className="kitchen-clock">
      {offline ? (
        <p>Sin conexión: tiempos congelados en la última consulta.</p>
      ) : clock.error ? (
        <p role="alert">No se pudo sincronizar el reloj: {clock.error}</p>
      ) : !clock.lastSyncedAt ? (
        <p role="status">Consultando hora del servidor…</p>
      ) : null}
      {clock.lastSyncedAt && (
        <small>Reloj sincronizado: {dateTime(clock.lastSyncedAt)} · CDMX</small>
      )}
    </div>
  );
}
export function TicketAge({ order }: { order: Order }) {
  const clock = useContext(Context);
  if (!['new', 'preparing', 'ready'].includes(order.status)) return null;
  return (
    <small className="ticket-age">
      Desde recepción:{' '}
      {clock.now === null
        ? 'Reloj por consultar'
        : elapsed(order.createdAt, clock.now)}
    </small>
  );
}
export function ProductionTimes({
  order,
  line,
}: {
  order: Order;
  line: ProductionLine;
}) {
  const clock = useContext(Context);
  const reference =
    line.componentKind === 'dish'
      ? order.items?.find((item) => item.id === line.itemId)?.kitchen
          ?.estimatedMinutes
      : null;
  return (
    <div className="production-time">
      <p>
        Primer inicio registrado:{' '}
        {line.startedAt ? dateTime(line.startedAt) : 'Sin inicio registrado'}
      </p>
      {line.startedAt &&
        (line.readyAt ? (
          <p>
            Inicio a todas listas:{' '}
            <strong>{elapsed(line.startedAt, Date.parse(line.readyAt))}</strong>
          </p>
        ) : line.pending + line.preparing > 0 ? (
          <p>
            Transcurrido desde inicio:{' '}
            <strong>
              {clock.now === null
                ? 'Reloj por consultar'
                : elapsed(line.startedAt, clock.now)}
            </strong>
          </p>
        ) : (
          <p>Fin de preparación no registrado.</p>
        ))}
      <p className="time-reference">
        {line.componentKind === 'extra'
          ? 'Extra sin estimación propia'
          : reference
            ? 'Referencia del platillo completo: ' +
              reference +
              ' min (catálogo al pedir)'
            : 'Platillo sin estimación declarada'}
      </p>
      {line.readyAt && (
        <small>Todas listas: {dateTime(line.readyAt)} · CDMX</small>
      )}
      {line.servedAt && (
        <small>
          Entrega completa registrada: {dateTime(line.servedAt)} · CDMX
        </small>
      )}
    </div>
  );
}
