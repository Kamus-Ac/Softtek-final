import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { FloorTable } from '../types';
import type { ServiceSignal } from '../service-signals';
import { elapsed } from '../elapsed';
import { service } from '@/config/navigation';
import { MealProgressControls } from './MealProgressControls';
import { ServiceIcon } from './ServiceIcon';

export function FloorServiceBoard({
  c,
  rows,
  now,
  stale,
  refreshing = false,
  onSelect,
}: {
  c: Workspace;
  rows: { table: FloorTable; signal: ServiceSignal }[];
  now: number;
  stale: boolean;
  /** Recarga en segundo plano con datos previos: no cambia el alto del panel. */
  refreshing?: boolean;
  onSelect: (id: string) => void;
}) {
  const tasks = rows.filter((row) => row.signal.priority <= 5);
  const next = tasks[0];
  const canAct =
    service(c.session!.user.role) && !stale && !c.busy && !c.offline;
  const act = (table: FloorTable, signal: ServiceSignal) => {
    if (['urgent', 'welcome'].includes(signal.kind))
      void c.run(() => c.newOrder(table.id));
    else if (signal.kind === 'ready' && signal.ready.length)
      void c.run(async () => {
        try {
          await c.mutate('/orders/' + signal.ready[0].id, 'PATCH', {
            status: 'served',
            expectedRevision: signal.ready[0].revision ?? 0,
          });
        } catch (error) {
          c.refresh();
          throw error;
        }
        c.setToast('Entrega completa registrada · ' + table.label);
      });
    else if (signal.partialReady.length)
      c.navigate('orders', signal.partialReady[0].id);
    else if (signal.kind === 'clearing' && table.activeVisit?.visual)
      void c.run(async () => {
        const visit = table.activeVisit!;
        await c.mutate('/floor-visits/' + visit.id + '/places', 'PUT', {
          expectedRevision: visit.visual!.revision,
          places: visit.visual!.places.map((row) =>
            row.state === 'dirty' ? { ...row, state: 'clear' } : row,
          ),
        });
        c.setToast('Recogida de platos confirmada · ' + table.label);
      });
    else onSelect(table.id);
  };
  return (
    <aside className="floor-service-board" aria-label="Prioridades de servicio">
      <div className="floor-board-title">
        <h3>Prioridades del servicio</h3>
        <span className="floor-task-count">
          {stale && !refreshing ? '—' : tasks.length} pendientes
        </span>
      </div>
      {stale && !refreshing && (
        <p className="floor-stale" role="status">
          Datos anteriores o incompletos. Las sugerencias no están actualizadas
          y las acciones rápidas están deshabilitadas.
        </p>
      )}
      {next ? (
        <section
          className={'floor-next signal-' + next.signal.kind}
          aria-label="Siguiente acción sugerida"
        >
          <span className="floor-signal-badge">
            <ServiceIcon kind={next.signal.kind} /> {next.signal.label}
          </span>
          <h4>{next.table.label}</h4>
          <p>{next.signal.detail}</p>
          {next.signal.anchor && (
            <p className="floor-action-time">
              {elapsed(next.signal.anchor, now)} ·{' '}
              {next.signal.partialReady.length && !next.signal.ready.length
                ? 'desde el último registro'
                : next.signal.kind === 'ready'
                  ? 'desde que está listo'
                  : next.signal.kind === 'pending'
                    ? 'desde el pedido'
                    : next.signal.kind === 'finishing'
                      ? 'desde la confirmación'
                      : 'de espera'}
            </p>
          )}
          {next.table.assignedWaiterName && (
            <p>Responsable: {next.table.assignedWaiterName}</p>
          )}
          <button
            className="floor-primary"
            disabled={!canAct}
            onClick={() => act(next.table, next.signal)}
          >
            {next.signal.verb}
            {next.signal.kind === 'ready' && next.signal.ready.length > 1
              ? ' · un pedido'
              : ''}
          </button>
          {next.signal.kind === 'ready' && next.signal.ready.length > 0 && (
            <small>
              Confirma solo cuando hayas llevado el pedido completo. No entrega
              los demás pedidos de la mesa.
            </small>
          )}
          {next.signal.partialReady.length > 0 && !next.signal.ready.length && (
            <small>
              Abre el pedido y confirma solo las unidades que lleves. Otras
              preparaciones siguen en Cocina.
            </small>
          )}
          <button
            className="floor-text-button"
            disabled={c.offline || c.busy}
            onClick={() => onSelect(next.table.id)}
          >
            Abrir detalle de {next.table.label}
          </button>
        </section>
      ) : (
        <p className="floor-help">
          {stale
            ? 'Actualiza Mesas para recuperar las señales.'
            : 'No hay tareas prioritarias según los registros disponibles. Revisa las mesas sin información.'}
        </p>
      )}
      <div className="floor-queue" aria-label="Cola sugerida de mesas">
        {tasks.slice(1, 6).map(({ table, signal }, index) => (
          <button
            key={table.id}
            className={'floor-queue-row signal-' + signal.kind}
            disabled={c.offline || c.busy}
            onClick={() => onSelect(table.id)}
          >
            <span className="floor-queue-rank">{index + 2}</span>
            <span>
              <strong>{table.label}</strong>
              <span>{signal.label}</span>
            </span>
            <span>
              {signal.anchor ? elapsed(signal.anchor, now) : 'Revisar'}
            </span>
          </button>
        ))}
      </div>
      {rows
        .filter((row) => row.signal.served.length && row.table.activeVisit)
        .slice(0, 3)
        .map(({ table }) => (
          <details className="floor-meal-check" key={table.id}>
            <summary>{table.label} · confirmar avance</summary>
            <MealProgressControls c={c} table={table} disabled={stale} />
          </details>
        ))}
      <details className="floor-priority-rules">
        <summary>Cómo se sugiere el orden</summary>
        <p>
          Primera atención vencida, pedidos listos, primera atención, cuenta,
          pedidos en cocina y cierre observado. Dentro de cada grupo, primero el
          registro más antiguo; sin fecha queda al final. No calcula rutas ni
          tiempos de traslado.
        </p>
        <p>
          Un pedido completamente listo permite confirmar su entrega completa.
          Cuando solo hay unidades listas, abre Pedidos para entregar cantidades
          por preparación. “Falta entregar” también considera unidades ya
          entregadas junto a otras pendientes; nunca deduce qué persona está
          comiendo.
        </p>
      </details>
    </aside>
  );
}
