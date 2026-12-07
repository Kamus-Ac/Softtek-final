'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { FloorState } from '../types';
import { errorMessage } from '@/lib/format';

export function useFloorState(c: Workspace) {
  const { api, base, offline, rid, revision } = c;
  const [poll, setPoll] = useState(0);
  const key = rid + '/' + revision + '/' + poll;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setPoll((value) => value + 1);
    };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const [result, setResult] = useState<{
    scope: string;
    key: string;
    value?: FloorState;
    receivedAt: number;
    error?: string;
  }>({ scope: rid, key: '', receivedAt: 0 });
  const [tick, setTick] = useState({ key: '', now: 0 });
  useEffect(() => {
    const controller = new AbortController();
    if (offline) return () => controller.abort();
    void api
      .request<FloorState>(base + '/floor-state', {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
        cache: 'no-store',
      })
      .then((value) => {
        if (
          value.schemaVersion !== 1 ||
          !Number.isFinite(Date.parse(value.serverNow)) ||
          !Array.isArray(value.tables)
        )
          throw new Error('Estado del plano no compatible.');
        if (!controller.signal.aborted)
          setResult({ scope: rid, key, value, receivedAt: performance.now() });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            scope: rid,
            key,
            value: previous.scope === rid ? previous.value : undefined,
            receivedAt: previous.receivedAt,
            error: errorMessage(error),
          }));
      });
    return () => controller.abort();
  }, [api, base, offline, rid, key]);
  const value = result.scope === rid ? result.value : undefined;
  const serverNow = value?.serverNow || '';
  const receivedAt = result.receivedAt;
  useEffect(() => {
    if (!serverNow) return;
    const timer = window.setInterval(
      () =>
        setTick({
          key: serverNow,
          now: Date.parse(serverNow) + performance.now() - receivedAt,
        }),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [serverNow, receivedAt]);
  return {
    state: value,
    error: result.scope === rid ? result.error : undefined,
    loading: !offline && key !== result.key,
    now: tick.key === serverNow ? tick.now : Date.parse(serverNow),
    expired:
      !!value &&
      tick.key === serverNow &&
      tick.now - Date.parse(serverNow) > 45000,
  };
}
