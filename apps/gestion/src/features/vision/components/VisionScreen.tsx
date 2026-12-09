'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ConciergeBell,
  Crosshair,
  Eraser,
  Hourglass,
  Info,
  Pentagon,
  Save,
  ScanLine,
  Trash2,
  UsersRound,
  Utensils,
} from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Frame, Table, Zone, VideoSource } from '@/types/domain';
import { errorMessage } from '@/lib/format';
import { LiveVisionPanel } from './LiveVisionPanel';
import { CameraCalibrationPanel } from './CameraCalibrationPanel';
import { CameraTablesPanel } from './CameraTablesPanel';
import { RecordingsPanel } from './RecordingsPanel';
import { VisionPanel } from './VisionPanel';
import styles from './Vision.module.css';

const scenarios = [
  ['arrive', '1. Llegan comensales', UsersRound],
  ['wait', '2. Espera sin atención', Hourglass],
  ['attend', '3. Mesero atiende', ConciergeBell],
  ['dish', '4. Llega un platillo', Utensils],
] as const;

export function VisionScreen({ c }: { c: Workspace }) {
  const [tables, setTables] = useState<Table[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [tableId, setTableId] = useState('');
  const [frame, setFrame] = useState(0);
  const [image, setImage] = useState('');
  const [points, setPoints] = useState<[number, number][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [observation, setObservation] = useState('');
  const [source, setSource] = useState<VideoSource>({
    kind: 'frames',
    label: 'simulacion.1',
    url: '',
  });
  const [videoUrl, setVideoUrl] = useState('');
  const objectUrl = useRef('');
  const { api, base, setError, revision, session } = c;
  useEffect(() => {
    let active = true;
    void Promise.all([
      api.request<Table[]>(base + '/tables'),
      api.request<Zone[]>(base + '/zones'),
      api.request<Frame[]>(base + '/vision/frames'),
      api.request<VideoSource>(base + '/vision/source'),
    ])
      .then(([tables, zones, frames, source]) => {
        if (!active) return;
        setTables(tables);
        setZones(zones);
        setFrames(frames);
        setSource(source);
        setTableId((current) => current || tables[0]?.id || '');
      })
      .catch((error) => setError(errorMessage(error)));
    return () => {
      active = false;
    };
  }, [api, base, revision, setError]);
  useEffect(() => {
    let active = true;
    let url = '';
    void fetch(
      (process.env.NEXT_PUBLIC_BETA_API || 'http://127.0.0.1:3150') +
        base +
        '/vision/frames/' +
        frame,
      { headers: { authorization: 'Bearer ' + session!.accessToken } },
    )
      .then((response) => {
        if (!response.ok) throw new Error('No se pudo cargar el fotograma');
        return response.blob();
      })
      .then((blob) => {
        if (active) {
          url = URL.createObjectURL(blob);
          setImage(url);
        }
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [base, frame, session, setError]);
  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );
  const formatPoints = (list: [number, number][]) =>
    list.map(([x, y]) => x * 1000 + ',' + y * 1000).join(' ');
  return (
    <div className={styles.vision}>
      {session && (
        <LiveVisionPanel
          key={base + ':' + session.accessToken}
          api={api}
          base={base}
          rid={c.rid}
        />
      )}
      {session && <CameraCalibrationPanel c={c} />}
      {session && <CameraTablesPanel api={api} base={base} />}
      {session && (
        <RecordingsPanel key={base + ':recordings'} api={api} base={base} />
      )}
      <VisionPanel title="Fuente de video" icon={Camera}>
        <form
          className={styles.formGrid}
          onSubmit={(event) => {
            event.preventDefault();
            void c.run(async () => {
              await c.mutate('/vision/source', 'PUT', source);
              c.setToast('Fuente guardada');
            });
          }}
        >
          <label>
            Tipo
            <select
              name="kind"
              value={source.kind}
              onChange={(event) =>
                setSource({
                  ...source,
                  kind: event.target.value as VideoSource['kind'],
                })
              }
            >
              <option value="frames">Fotogramas de simulacion.1</option>
              <option value="file">Video local</option>
              <option value="camera">Cámara IP</option>
            </select>
          </label>
          <label>
            Nombre
            <input
              value={source.label}
              onChange={(event) =>
                setSource({ ...source, label: event.target.value })
              }
            />
          </label>
          <label>
            URL de cámara (HTTP, HTTPS o RTSP)
            <input
              value={source.url}
              onChange={(event) =>
                setSource({ ...source, url: event.target.value })
              }
              placeholder="rtsp://camara/stream"
            />
          </label>
          <label>
            Abrir video local
            <input
              id="local-file"
              type="file"
              accept="video/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
                objectUrl.current = URL.createObjectURL(file);
                setVideoUrl(objectUrl.current);
                setSource({ kind: 'file', label: file.name, url: '' });
              }}
            />
          </label>
          <button className={styles.primary} disabled={c.busy}>
            <Save aria-hidden /> Guardar fuente
          </button>
        </form>
        <p className={styles.muted}>
          El video local se reproduce en tu navegador. Para ver una cámara RTSP,
          conecta el productor de visión.
        </p>
      </VisionPanel>
      <details className={`${styles.panel} ${styles.simulation}`}>
        <summary>Simulación sin cámara (fotogramas de prueba)</summary>
        <VisionPanel title="Escena de simulación" icon={ScanLine}>
          <p className={styles.note}>
            <Info aria-hidden />
            Demo sin cámara: usa los fotogramas grabados de prueba para simular
            observaciones. Para tu cámara real usa «Calibrar la cámara».
          </p>
          <div className={styles.formGrid}>
            <label>
              Mesa de la escena
              <select
                value={tableId}
                onChange={(event) => setTableId(event.target.value)}
              >
                {tables.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fotograma
              <select
                value={frame}
                onChange={(event) => setFrame(Number(event.target.value))}
              >
                {frames.map((f) => (
                  <option value={f.index} key={f.index}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={`vision-scene ${styles.media}`}>
            {videoUrl && source.kind === 'file' ? (
              <video controls src={videoUrl} style={{ width: '100%' }} />
            ) : (
              <>
                {/* Blob URLs and private camera streams cannot use the Next image optimizer. */}
                {image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    id="frame-image"
                    alt="Fotograma de simulación"
                    src={
                      source.kind === 'camera' && /^https?:/.test(source.url)
                        ? source.url
                        : image
                    }
                  />
                )}
                <svg
                  id="zone-canvas"
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  style={{
                    pointerEvents: drawing ? 'auto' : 'none',
                    cursor: drawing ? 'crosshair' : 'default',
                  }}
                  onClick={(event) => {
                    if (!drawing || points.length >= 20) return;
                    const rect = event.currentTarget.getBoundingClientRect();
                    setPoints([
                      ...points,
                      [
                        (event.clientX - rect.left) / rect.width,
                        (event.clientY - rect.top) / rect.height,
                      ],
                    ]);
                  }}
                >
                  {zones.map((z) => (
                    <polygon
                      key={z.id}
                      points={formatPoints(z.points)}
                      fill="#22c55e33"
                      stroke="#22c55e"
                      strokeWidth="4"
                    />
                  ))}
                  <polyline
                    points={formatPoints(points)}
                    fill="#f59e0b33"
                    stroke="#f59e0b"
                    strokeWidth="5"
                  />
                </svg>
              </>
            )}
          </div>
          <p id="zone-hint" className={styles.muted}>
            {drawing
              ? points.length + ' puntos. Guarda al terminar.'
              : 'Selecciona una mesa y dibuja su zona sobre la imagen.'}
          </p>
          <div className={styles.actions}>
            <button
              data-active={drawing}
              onClick={() => {
                setDrawing(true);
                setPoints([]);
              }}
            >
              <Crosshair aria-hidden /> Dibujar zona
            </button>
            <button
              className={styles.primary}
              disabled={c.busy}
              onClick={() =>
                void c.run(async () => {
                  await c.mutate('/zones', 'POST', { tableId, points });
                  setPoints([]);
                  setDrawing(false);
                  c.setToast('Zona guardada');
                })
              }
            >
              <Save aria-hidden /> Guardar zona
            </button>
            <button onClick={() => setPoints([])}>
              <Eraser aria-hidden /> Borrar puntos
            </button>
          </div>
          <div className={`${styles.actions} ${styles.scenario}`}>
            {scenarios.map(([action, label, Icon]) => (
              <button
                disabled={c.busy}
                key={action}
                onClick={() =>
                  void c.run(async () => {
                    const result = await c.mutate<{
                      observation: { guests: number };
                      result: { unattended: boolean };
                    }>('/vision/observe', 'POST', {
                      tableId,
                      action,
                      frameIndex: frame,
                    });
                    setObservation(
                      'Observación simulada: ' +
                        result.observation.guests +
                        ' comensales · ' +
                        (result.result.unattended
                          ? 'Alerta enviada y mesa sin atender.'
                          : 'Mesa actualizada.'),
                    );
                  })
                }
              >
                <Icon aria-hidden /> {label}
              </button>
            ))}
          </div>
          <div id="observation" role="status" className={styles.observation}>
            {observation}
          </div>
          <h3 className={styles.zonesTitle}>
            <Pentagon aria-hidden /> Zonas guardadas
          </h3>
          {zones.map((z) => (
            <p key={z.id} className={styles.zoneRow}>
              <span>
                {tables.find((t) => t.id === z.tableId)?.label} ·{' '}
                {z.points.length} puntos
              </span>
              <button
                className={styles.danger}
                onClick={() =>
                  void c.run(async () => {
                    await c.mutate('/zones/' + z.id, 'DELETE');
                  })
                }
              >
                <Trash2 aria-hidden /> Eliminar zona
              </button>
            </p>
          ))}
        </VisionPanel>
      </details>
    </div>
  );
}
