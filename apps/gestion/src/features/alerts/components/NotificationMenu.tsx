'use client';

import { ArrowRight, Bell, Clock3, RefreshCw } from 'lucide-react';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { useEffect, useRef, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { dateTime } from '@/lib/format';
import type { Table } from '@/types/domain';

export function NotificationMenu({
  c,
  onToggle,
  openAlerts,
}: {
  c: Workspace;
  onToggle: () => void;
  openAlerts: (id?: string) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [tableNames, setTableNames] = useState<Record<string, string>>({});
  const { events, error } = c.alerts ?? {};
  const attention = events?.filter(
    (event) => event.eventType === 'table_unattended',
  );
  const unacknowledged =
    attention?.filter((event) => !event.acknowledgedAt).length ?? 0;
  const recentTableIds = attention
    ?.slice(0, 6)
    .map((event) => event.tableId)
    .join(',');
  const { api, base, offline } = c;

  useEffect(() => {
    if (!recentTableIds || offline) return;
    const controller = new AbortController();
    void api
      .request<Table[]>(base + '/tables', { signal: controller.signal })
      .then((tables) => {
        if (!controller.signal.aborted) {
          setTableNames(
            Object.fromEntries(tables.map((table) => [table.id, table.label])),
          );
        }
      })
      .catch(() => {
        // The alert detail remains available if table labels cannot be loaded.
      });
    return () => controller.abort();
  }, [api, base, recentTableIds, offline]);

  const goToAlerts = (id?: string) => {
    menu.current?.hidePopover();
    openAlerts(id);
  };

  return (
    <>
      <button
        type="button"
        className="header-control relative size-10 px-0!"
        popoverTarget="workspace-notifications"
        aria-controls="workspace-notifications"
        aria-label={
          unacknowledged
            ? 'Notificaciones, ' + unacknowledged + ' por revisar'
            : 'Notificaciones'
        }
        title="Notificaciones"
        onClick={() => {
          if (!menu.current?.matches(':popover-open')) c.refreshAlerts();
          onToggle();
        }}
      >
        <Bell className="size-4" aria-hidden />
        {unacknowledged > 0 && (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 min-w-4 rounded-full bg-danger-fill px-1 text-center text-[0.625rem] leading-4 font-semibold text-white"
          >
            {unacknowledged > 99 ? '99+' : unacknowledged}
          </span>
        )}
      </button>
      <div
        id="workspace-notifications"
        ref={menu}
        popover="auto"
        role="group"
        aria-labelledby="workspace-notifications-title"
        className="fixed inset-auto top-[3.75rem] right-3 m-0 max-h-[calc(100dvh-4.5rem)] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl bg-panel p-1.5 text-ink shadow-lg sm:right-[max(1.5rem,calc((100vw-100rem)/2+1.5rem))]"
      >
        <div className="flex items-center justify-between gap-2 rounded-lg bg-subtle px-2.5 py-2">
          <h2
            id="workspace-notifications-title"
            className="m-0 text-sm font-semibold"
          >
            Notificaciones
          </h2>
          <button
            type="button"
            aria-label="Actualizar notificaciones"
            title="Actualizar notificaciones"
            disabled={c.offline}
            className="grid size-8 place-items-center rounded-md bg-transparent text-muted hover:bg-control hover:text-ink"
            onClick={c.refreshAlerts}
          >
            <RefreshCw className="size-3.5" aria-hidden />
          </button>
        </div>
        <div className="py-1">
          {(c.offline || error) && (
            <Notice
              tone="warning"
              title={
                c.offline
                  ? 'Notificaciones sin conexión'
                  : 'No se pudieron actualizar las notificaciones'
              }
            >
              {events
                ? 'Se conservan los avisos de la última consulta.'
                : 'Cuando haya conexión, usa Actualizar notificaciones para recuperar los avisos.'}
            </Notice>
          )}
          {!events && !error && !c.offline && (
            <LoadingState title="Revisando avisos de las mesas" shape="list" />
          )}
          {attention?.length === 0 && !error && !c.offline && (
            <p className="m-0 px-2.5 py-4 text-sm text-muted">
              No hay alertas de atención.
            </p>
          )}
          {!!attention?.length && (
            <ul className="m-0 grid list-none gap-1 p-0">
              {attention.slice(0, 6).map((event) => (
                <li key={event.id}>
                  <button
                    type="button"
                    className="flex min-h-12 w-full items-start gap-2.5 rounded-md bg-subtle px-2.5 py-2 text-left hover:bg-selected"
                    onClick={() => goToAlerts(event.id)}
                  >
                    <Clock3
                      className="mt-0.5 size-4 shrink-0 text-muted"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        Mesa sin atender
                      </span>
                      <span className="block text-xs text-muted wrap-break-word">
                        {event.tableId &&
                          (c.data.tables?.find(
                            (table) => table.id === event.tableId,
                          )?.label ||
                            tableNames[event.tableId] ||
                            'Mesa')}{' '}
                        · {dateTime(event.occurredAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-[0.6875rem] text-muted">
                      {event.acknowledgedAt ? 'Reconocida' : 'Por revisar'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg bg-subtle">
          <button
            type="button"
            className="flex min-h-10 w-full items-center justify-between gap-2 rounded-md bg-transparent px-2.5 text-left text-sm font-medium hover:bg-selected"
            onClick={() => goToAlerts()}
          >
            Ver todas las alertas{' '}
            <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />
          </button>
        </div>
      </div>
    </>
  );
}
