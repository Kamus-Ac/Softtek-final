'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { ApiError } from '@/lib/api-client';

export type CameraTableState = 'free' | 'occupied' | 'attended' | 'unattended';
export interface CameraTable {
  tableId: string;
  label: string;
  state: CameraTableState;
  customers: number;
  waiters: number;
  secondsSinceService: number;
  occupiedSince?: string;
}
export interface CameraTables {
  status: 'loading' | 'offline' | 'ready' | 'unavailable';
  capturedAt?: string;
  tables: CameraTable[];
  byTable: Record<string, CameraTable>;
  unattended: CameraTable[];
}

type Response =
  | { status: 'offline' }
  | {
      status: 'ready';
      state: { capturedAt: string; tables: CameraTable[] };
    };

const empty = (status: CameraTables['status']): CameraTables => ({
  status,
  tables: [],
  byTable: {},
  unattended: [],
});

/** Estado de mesas que publica la cámara (/vision/tables-state), consultado cada 5 s. */
export function useCameraTables(
  { api, base, offline }: Pick<Workspace, 'api' | 'base' | 'offline'>,
  intervalMs = 5000,
): CameraTables {
  const [result, setResult] = useState<CameraTables>(() => empty('loading'));
  useEffect(() => {
    if (offline) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const response = await api.request<Response>(
          base + '/vision/tables-state',
          { cache: 'no-store', signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (response.status !== 'ready') setResult(empty('offline'));
        else {
          const tables = response.state.tables;
          setResult({
            status: 'ready',
            capturedAt: response.state.capturedAt,
            tables,
            byTable: Object.fromEntries(tables.map((t) => [t.tableId, t])),
            unattended: tables
              .filter((t) => t.state === 'unattended')
              .sort((a, b) => b.secondsSinceService - a.secondsSinceService),
          });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (
          error instanceof ApiError &&
          [401, 403, 404].includes(error.status)
        ) {
          setResult(empty('unavailable'));
          return;
        }
      }
      timer = setTimeout(() => void poll(), intervalMs);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [api, base, offline, intervalMs]);
  return result;
}

export const waitLabel = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export const cameraStateLabel: Record<CameraTableState, string> = {
  free: 'Libre',
  occupied: 'Ocupada',
  attended: 'Atendida',
  unattended: 'Sin atender',
};
