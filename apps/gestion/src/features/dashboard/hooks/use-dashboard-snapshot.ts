'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { WorkspaceData } from '@/types/domain';
import { errorMessage } from '@/lib/format';

const endpoints = {
  reports: '/reports',
  tables: '/tables',
  orders: '/orders',
  reservations: '/reservations',
  events: '/vision-events',
} as const;
export type DashboardSource = keyof typeof endpoints;
type State = {
  scope: string;
  data: WorkspaceData;
  updatedAt: Partial<Record<DashboardSource, string>>;
  errors: Partial<Record<DashboardSource, string>>;
  requestKey: string;
};
const empty = (scope: string): State => ({
  scope,
  data: {},
  updatedAt: {},
  errors: {},
  requestKey: '',
});
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const text = (value: unknown) => typeof value === 'string' && value.length > 0;
const date = (value: unknown) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));
const subscribeOnline = (notify: () => void) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};

// Runtime checks prevent missing/invalid API fields from becoming plausible zeroes.
function valid(source: DashboardSource, value: unknown): boolean {
  if (source === 'reports') {
    if (!record(value)) return false;
    return (
      [
        'tables',
        'occupied',
        'activeOrders',
        'revenueCents',
        'reservations',
        'alerts',
      ].every((key) => count(value[key])) &&
      (value.occupied as number) <= (value.tables as number) &&
      (value.averageFirstServiceSeconds === null ||
        count(value.averageFirstServiceSeconds))
    );
  }
  return (
    Array.isArray(value) &&
    value.every((row: unknown) => {
      if (!record(row) || !text(row.id)) return false;
      if (source === 'tables') return text(row.label) && text(row.status);
      if (source === 'orders')
        return (
          text(row.tableLabel) &&
          text(row.status) &&
          typeof row.item === 'string'
        );
      if (source === 'reservations')
        return (
          text(row.name) &&
          text(row.tableLabel) &&
          text(row.status) &&
          count(row.guests) &&
          date(row.startsAt)
        );
      return (
        text(row.eventType) &&
        (row.tableId === null || text(row.tableId)) &&
        date(row.occurredAt) &&
        (row.acknowledgedAt === null || date(row.acknowledgedAt))
      );
    })
  );
}

export function useDashboardSnapshot(c: Workspace) {
  const scope = c.rid + '/' + c.session!.user.id;
  const [state, setState] = useState<State>(() => empty(scope));
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [attempt, setAttempt] = useState(0);
  const { api, base, revision } = c;
  const requestKey = revision + '/' + attempt;

  useEffect(() => {
    const reconnect = () => setAttempt((value) => value + 1);
    window.addEventListener('online', reconnect);
    const timer = window.setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible')
        setAttempt((value) => value + 1);
    }, 30000);
    return () => {
      window.removeEventListener('online', reconnect);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    if (!online) return () => controller.abort();
    const requests = (Object.keys(endpoints) as DashboardSource[]).map(
      async (source) => {
        try {
          const value = await api.request<unknown>(base + endpoints[source], {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
            cache: 'no-store',
          });
          if (!valid(source, value))
            throw new Error('Respuesta incompleta o inválida de la API.');
          return { source, value, at: new Date().toISOString(), error: '' };
        } catch (error) {
          return { source, error: errorMessage(error) };
        }
      },
    );
    void Promise.all(requests).then((results) => {
      if (controller.signal.aborted) return;
      setState((previous) => {
        const next = previous.scope === scope ? previous : empty(scope);
        let data = { ...next.data };
        const updatedAt = { ...next.updatedAt };
        const errors: State['errors'] = {};
        for (const result of results) {
          if (result.error) errors[result.source] = result.error;
          else {
            data = { ...data, [result.source]: result.value };
            updatedAt[result.source] = result.at;
          }
        }
        return { scope, data, updatedAt, errors, requestKey };
      });
    });
    return () => controller.abort();
  }, [api, base, scope, online, requestKey]);

  // Never expose a previous restaurant's data, even before effect cleanup.
  const current = state.scope === scope ? state : empty(scope);
  return {
    ...current,
    online,
    loading: online && current.requestKey !== requestKey,
    refresh: () => setAttempt((value) => value + 1),
  };
}
export type DashboardSnapshot = ReturnType<typeof useDashboardSnapshot>;
