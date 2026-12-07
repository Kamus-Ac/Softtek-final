'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Film, Play } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { ApiError } from '@/lib/api-client';
import { VisionPanel } from './VisionPanel';
import styles from './Vision.module.css';

type Recording = {
  id: string;
  cameraId: string;
  startedAt: string;
  endedAt: string;
  frames: number;
  sizeBytes: number;
};

type RecordingList = {
  since: string;
  until: string;
  recordings: Recording[];
  retentionHours: number;
};

const localDay = (date = new Date()) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

const time = (value: string) =>
  new Date(value).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

/** Grabaciones de la cámara por día, como un sistema de videovigilancia. Solo gerencia. */
export function RecordingsPanel({
  api,
  base,
}: Pick<Workspace, 'api' | 'base'>) {
  const [day, setDay] = useState(localDay());
  const [list, setList] = useState<RecordingList | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Recording | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const videoUrl = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const [y, m, d] = day.split('-').map(Number);
    const since = new Date(y, m - 1, d).toISOString();
    const until = new Date(y, m - 1, d + 1).toISOString();
    const load = () =>
      api
        .request<RecordingList>(
          `${base}/vision/recordings?since=${encodeURIComponent(since)}&until=${encodeURIComponent(until)}`,
          { cache: 'no-store', signal: controller.signal },
        )
        .then((result) => {
          setList(result);
          setError('');
        })
        .catch((reason) => {
          if (controller.signal.aborted) return;
          setError(
            reason instanceof ApiError || reason instanceof Error
              ? reason.message
              : 'No se pudieron cargar las grabaciones',
          );
        });
    void load();
    const timer = setInterval(() => void load(), 60000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [api, base, day]);

  useEffect(
    () => () => {
      if (videoUrl.current) URL.revokeObjectURL(videoUrl.current);
    },
    [],
  );

  async function play(recording: Recording) {
    setSelected(recording);
    setVideo(null);
    try {
      const file = await api.blob(`${base}/vision/recordings/${recording.id}`);
      if (videoUrl.current) URL.revokeObjectURL(videoUrl.current);
      videoUrl.current = URL.createObjectURL(file);
      setVideo(videoUrl.current);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'No se pudo abrir el video',
      );
    }
  }

  return (
    <VisionPanel title="Grabaciones" icon={Film}>
      <div className={styles.actions}>
        <label>
          Día{' '}
          <input
            type="date"
            value={day}
            max={localDay()}
            onChange={(event) =>
              event.target.value && setDay(event.target.value)
            }
          />
        </label>
      </div>
      {list && (
        <p className={styles.muted}>
          {list.recordings.length} bloques · se conservan {list.retentionHours}{' '}
          h y luego se borran solos.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {selected && (
        <div className={`vision-scene ${styles.media}`}>
          {video ? (
            <video
              key={video}
              src={video}
              controls
              autoPlay
              muted
              playsInline
              aria-label={`Grabación de ${time(selected.startedAt)} a ${time(selected.endedAt)}`}
            />
          ) : (
            <p className={styles.muted}>Cargando video…</p>
          )}
          {video && (
            <a
              href={video}
              download={`camara-${selected.id}.mp4`}
              className={styles.muted}
            >
              <Download aria-hidden /> Descargar este bloque
            </a>
          )}
        </div>
      )}
      {list && !list.recordings.length && (
        <p className={styles.muted}>
          Sin grabaciones ese día. Inicia live.py con --grabar.
        </p>
      )}
      {list?.recordings.map((recording) => (
        <article key={recording.id} className="list-row">
          <div>
            <strong>
              {time(recording.startedAt)} – {time(recording.endedAt)}
            </strong>
            <small>
              {recording.frames} cuadros ·{' '}
              {(recording.sizeBytes / 1024 / 1024).toFixed(1)} MB
            </small>
          </div>
          <button
            type="button"
            aria-pressed={selected?.id === recording.id}
            onClick={() => void play(recording)}
          >
            <Play aria-hidden /> Ver
          </button>
        </article>
      ))}
    </VisionPanel>
  );
}
