'use client';

import { useEffect, useState } from 'react';
import { Armchair, Image as ImageIcon } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { ApiError } from '@/lib/api-client';
import { VisionPanel } from './VisionPanel';
import styles from './Vision.module.css';

type CameraTable = {
  tableId: string;
  label: string;
  state: 'free' | 'occupied' | 'attended' | 'unattended';
  customers: number;
  waiters: number;
  secondsSinceService: number;
  occupiedSince?: string;
};

type TablesState = {
  capturedAt: string;
  counts: {
    tables: number;
    occupied: number;
    free: number;
    unattended: number;
  };
  tables: CameraTable[];
  annotatedJpeg?: string;
};

type TablesResponse =
  { status: 'offline' } | { status: 'ready'; state: TablesState };

const stateLabel = {
  free: 'Libre',
  occupied: 'Ocupada',
  attended: 'Atendida',
  unattended: 'Sin atender',
};

const minutes = (seconds: number) => {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')} s`;
};

/** Conteo de mesas y espera por mesa según la cámara (Detectron2 + SAM 2.1). */
export function CameraTablesPanel({
  api,
  base,
}: Pick<Workspace, 'api' | 'base'>) {
  const [result, setResult] = useState<TablesResponse | 'denied' | null>(null);
  const [showImage, setShowImage] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let next: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await api.request<TablesResponse>(
          base + '/vision/tables-state',
          { cache: 'no-store', signal: controller.signal },
        );
        if (!controller.signal.aborted) setResult(response);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          setResult('denied');
          return;
        }
      }
      next = setTimeout(() => void poll(), 10000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(next);
    };
  }, [api, base]);

  if (result === 'denied') return null;
  const state = result?.status === 'ready' ? result.state : undefined;
  return (
    <VisionPanel title="Mesas según la cámara" icon={Armchair}>
      {!state && (
        <p className={styles.muted}>
          {result
            ? 'Sin análisis reciente. Inicia live.py con --mesas.'
            : 'Consultando la cámara…'}
        </p>
      )}
      {state && (
        <>
          <p role="status">
            <strong>{state.counts.tables}</strong> mesas ·{' '}
            <strong>{state.counts.occupied}</strong> ocupadas ·{' '}
            <strong>{state.counts.free}</strong> libres ·{' '}
            <strong>{state.counts.unattended}</strong> sin atender
          </p>
          <p className={styles.muted}>
            Último análisis:{' '}
            {new Date(state.capturedAt).toLocaleTimeString('es-MX')}
          </p>
          {state.tables.map((table) => (
            <article
              key={table.tableId}
              className="list-row"
              data-state={table.state}
            >
              <div>
                <strong>
                  {table.label} · {stateLabel[table.state]}
                </strong>
                <small>
                  {table.customers} clientes · {table.waiters} staff
                  {table.state !== 'free'
                    ? ' · sin atención desde hace ' +
                      minutes(table.secondsSinceService)
                    : ''}
                </small>
              </div>
            </article>
          ))}
          {state.annotatedJpeg && (
            <div className={styles.actions}>
              <button type="button" onClick={() => setShowImage((v) => !v)}>
                <ImageIcon aria-hidden />
                {showImage ? 'Ocultar imagen' : 'Ver imagen analizada'}
              </button>
            </div>
          )}
          {showImage && state.annotatedJpeg && (
            <div className={`vision-scene ${styles.media}`}>
              {/* Private, in-memory JPEG. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={'data:image/jpeg;base64,' + state.annotatedJpeg}
                alt="Último cuadro analizado con mesas y personas"
              />
            </div>
          )}
        </>
      )}
    </VisionPanel>
  );
}
