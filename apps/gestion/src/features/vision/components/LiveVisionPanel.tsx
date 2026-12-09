'use client';

import { useEffect, useState } from 'react';
import {
  Image as ImageIcon,
  Layers2,
  Radio,
  Video,
  VideoOff,
} from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { ApiError } from '@/lib/api-client';
import { VisionPanel } from './VisionPanel';
import styles from './Vision.module.css';

type LiveFrame = {
  restaurantId: string;
  cameraId: string;
  capturedAt: string;
  expiresInMs: number;
  source: 'sample' | 'usb' | 'webcam' | 'rtsp';
  sourceLabel?: string;
  jpeg: string;
  annotatedJpeg?: string;
  analysisStatus: 'disabled' | 'pending' | 'ready' | 'degraded';
};

type LiveResponse =
  { status: 'offline' } | { status: 'live'; frame: LiveFrame };

type ViewState =
  | { status: 'connecting' | 'offline' | 'retrying' | 'denied' }
  | { status: 'live'; frame: LiveFrame };

const statusLabel = {
  connecting: 'Conectando con la cámara…',
  offline: 'Sin señal',
  retrying: 'Reconectando con la cámara…',
  denied: 'Acceso a Visión en vivo revocado',
  live: 'Señal activa',
};

const sourceName = {
  sample: 'Fuente de prueba',
  usb: 'Cámara USB',
  webcam: 'Webcam',
  rtsp: 'Cámara IP',
};

const analysisLabel = {
  disabled: 'Análisis desactivado',
  pending: 'Esperando análisis',
  ready: 'Análisis disponible',
  degraded: 'Análisis degradado',
};

export function LiveVisionPanel({
  api,
  base,
  rid,
}: Pick<Workspace, 'api' | 'base' | 'rid'>) {
  const [open, setOpen] = useState(false);
  return (
    <VisionPanel title="En vivo" icon={Radio}>
      <div className={styles.actions}>
        <button onClick={() => setOpen((value) => !value)}>
          {open ? <VideoOff aria-hidden /> : <Video aria-hidden />}
          {open ? 'Cerrar visor' : 'Abrir visor en vivo'}
        </button>
      </div>
      {open && <LiveFeed api={api} base={base} rid={rid} />}
    </VisionPanel>
  );
}

function LiveFeed({ api, base, rid }: Pick<Workspace, 'api' | 'base' | 'rid'>) {
  const [view, setView] = useState<ViewState>({ status: 'connecting' });
  const [showMasks, setShowMasks] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let next: ReturnType<typeof setTimeout>;
    let expiration: ReturnType<typeof setTimeout>;
    let lastFrame: LiveFrame | undefined;

    const loseSignal = (status: 'offline' | 'retrying' | 'denied') => {
      clearTimeout(expiration);
      lastFrame = undefined;
      setView({ status });
    };

    async function poll() {
      const requestedAt = performance.now();
      let delay = 250;
      const timeout = AbortSignal.timeout(3000);
      try {
        const result = await api.request<LiveResponse>(base + '/vision/live', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, timeout]),
        });
        if (controller.signal.aborted) return;
        if (result.status === 'offline' || result.frame.restaurantId !== rid) {
          loseSignal('offline');
          delay = 500;
        } else {
          const frame = result.frame;
          const remaining =
            frame.expiresInMs - (performance.now() - requestedAt);
          if (remaining <= 0) {
            loseSignal('offline');
          } else if (
            !lastFrame ||
            lastFrame.cameraId !== frame.cameraId ||
            Date.parse(frame.capturedAt) >= Date.parse(lastFrame.capturedAt)
          ) {
            clearTimeout(expiration);
            lastFrame = frame;
            setView({ status: 'live', frame });
            expiration = setTimeout(() => loseSignal('offline'), remaining);
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          loseSignal('denied');
          return;
        }
        loseSignal('retrying');
        delay = 1000;
      }
      next = setTimeout(() => void poll(), delay);
    }

    void poll();
    return () => {
      controller.abort();
      clearTimeout(next);
      clearTimeout(expiration);
    };
  }, [api, base, rid]);

  const analyzed = useLastAnalysis(api, base, showMasks);
  const frame = view.status === 'live' ? view.frame : undefined;
  const own =
    showMasks && frame?.analysisStatus === 'ready' && frame.annotatedJpeg;
  // En modo mesas la cámara publica el cuadro analizado aparte, cada pocos segundos.
  const annotated = own || (showMasks && analyzed?.annotatedJpeg);
  return (
    <>
      <p role="status" className={styles.liveStatus} data-status={view.status}>
        <Radio aria-hidden /> {statusLabel[view.status]}
      </p>
      {frame && (
        <>
          <p className={styles.muted}>
            {sourceName[frame.source]}
            {frame.sourceLabel ? ' · ' + frame.sourceLabel : ''}
            {frame.analysisStatus !== 'disabled'
              ? ' · ' + analysisLabel[frame.analysisStatus]
              : ''}
          </p>
          <div className={styles.segmented}>
            <button
              type="button"
              aria-pressed={!showMasks}
              onClick={() => setShowMasks(false)}
            >
              <ImageIcon aria-hidden /> Original
            </button>
            <button
              type="button"
              aria-pressed={showMasks}
              onClick={() => setShowMasks(true)}
            >
              <Layers2 aria-hidden /> Máscaras
            </button>
          </div>
          {showMasks && !annotated && (
            <p className={styles.muted}>
              {frame.analysisStatus === 'disabled'
                ? 'Sin máscaras todavía: aparecen cuando el análisis de mesas está activo (paso 3 de «Calibrar la cámara»).'
                : 'Mostrando la imagen original mientras llegan las máscaras.'}
            </p>
          )}
          {showMasks && !own && annotated && analyzed && (
            <p className={styles.muted}>
              Último análisis de mesas:{' '}
              {new Date(analyzed.capturedAt).toLocaleTimeString('es-MX')} · se
              actualiza cada pocos segundos.
            </p>
          )}
          <div className={`vision-scene ${styles.media}`}>
            {/* Private, in-memory JPEG. Next's optimizer would make a separate request. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={'data:image/jpeg;base64,' + (annotated || frame.jpeg)}
              alt={
                annotated
                  ? 'Cuadro en vivo con máscaras'
                  : 'Cuadro en vivo original'
              }
            />
          </div>
        </>
      )}
    </>
  );
}

type Analysis = { capturedAt: string; annotatedJpeg?: string };

/** Último cuadro analizado por el análisis de mesas (`/vision/tables-state`). */
function useLastAnalysis(
  api: Workspace['api'],
  base: string,
  enabled: boolean,
): Analysis | undefined {
  const [analysis, setAnalysis] = useState<Analysis>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let next: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await api.request<
          { status: 'offline' } | { status: 'ready'; state: Analysis }
        >(base + '/vision/tables-state', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setAnalysis(result.status === 'ready' ? result.state : undefined);
      } catch {
        if (controller.signal.aborted) return;
      }
      next = setTimeout(() => void poll(), 3000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(next);
    };
  }, [api, base, enabled]);
  return enabled ? analysis : undefined;
}
