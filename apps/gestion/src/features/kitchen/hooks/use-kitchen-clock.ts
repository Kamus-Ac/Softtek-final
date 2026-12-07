'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { errorMessage } from '@/lib/format';

export function useKitchenClock(c: Workspace) {
  const [clock, setClock] = useState<{
    now: number | null;
    lastSyncedAt: string | null;
    error: string;
  }>({ now: null, lastSyncedAt: null, error: '' });
  const api = c.api,
    base = c.base,
    offline = c.offline;
  useEffect(() => {
    if (offline) return;
    let active = true;
    let anchor: { server: number; local: number } | null = null;
    let pending: AbortController | null = null;
    const load = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const response = await api.request<{ serverNow: string }>(
          base + '/kitchen/clock',
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        if (
          typeof response.serverNow !== 'string' ||
          !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(response.serverNow)
        )
          throw new Error('La hora del servidor no es válida');
        const server = Date.parse(response.serverNow);
        if (!Number.isFinite(server))
          throw new Error('La hora del servidor no es válida');
        if (active && !controller.signal.aborted) {
          anchor = { server, local: performance.now() };
          setClock({
            now: server,
            lastSyncedAt: response.serverNow,
            error: '',
          });
        }
      } catch (err) {
        if (active && !controller.signal.aborted)
          setClock((value) => ({ ...value, error: errorMessage(err) }));
      }
    };
    void load();
    const ticker = setInterval(() => {
      const current = anchor;
      if (current && active)
        setClock((value) => ({
          ...value,
          now: current.server + performance.now() - current.local,
        }));
    }, 1000);
    const resync = setInterval(() => {
      void load();
    }, 30000);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(ticker);
      clearInterval(resync);
    };
  }, [api, base, offline]);
  return clock;
}
