'use client';
import { useEffect, useState } from 'react';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { labels } from '@/config/navigation';
import { dateTime, errorMessage } from '@/lib/format';

type History = {
  revision: number;
  hasLegacyGap: boolean;
  events: {
    revision: number;
    fromStatus: string | null;
    toStatus: string;
    actorName: string;
    source: string;
    reason: string;
    occurredAt: string;
  }[];
};
export function OrderHistory({
  c,
  orderId,
  revision,
}: {
  c: Workspace;
  orderId: string;
  revision: number;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const api = c.api,
    base = c.base;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void api
      .request<History>(base + '/orders/' + orderId + '/history', {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      })
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setError('');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      });
    return () => controller.abort();
  }, [api, base, orderId, revision, open, retry]);
  return (
    <details
      className="order-history"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Historial del pedido</summary>
      {open && (
        <>
          {!data && !error && (
            <LoadingState
              title="Consultando el historial del pedido"
              description="Estamos recuperando los cambios de estado y sus responsables."
              shape="list"
            />
          )}
          {error && (
            <Notice
              tone="error"
              title="No se pudo consultar el historial del pedido"
            >
              {error} Cierra y vuelve a abrir el historial para consultarlo otra
              vez.
            </Notice>
          )}
          {data && (
            <>
              <p>Registro consultado · revisión {data.revision} · horas CDMX</p>
              {data.revision !== revision && (
                <p role="note">
                  El pedido cambió. Actualiza Pedidos antes de operar.
                </p>
              )}
              {data.hasLegacyGap && (
                <p role="note">
                  Pedido anterior a la auditoría: no se inventan estados ni
                  usuarios previos.
                </p>
              )}
              <ol>
                {data.events.map((event) => (
                  <li key={event.revision}>
                    <strong>
                      {event.fromStatus
                        ? (labels[event.fromStatus] || event.fromStatus) + ' a '
                        : 'Creado · '}
                      {labels[event.toStatus] || event.toStatus}
                    </strong>
                    <span>
                      {event.actorName}
                      {event.source === 'internal' ? ' · proceso interno' : ''}
                    </span>
                    <time dateTime={event.occurredAt}>
                      {dateTime(event.occurredAt)}
                    </time>
                    {!!event.reason && <span>Motivo: {event.reason}</span>}
                  </li>
                ))}
              </ol>
              {!data.events.length && (
                <p>Sin operaciones registradas desde esta versión.</p>
              )}
            </>
          )}
          <button
            type="button"
            className="secondary"
            disabled={c.offline}
            onClick={() => {
              setRetry((value) => value + 1);
              c.refresh();
            }}
          >
            Actualizar historial
          </button>
        </>
      )}
    </details>
  );
}
