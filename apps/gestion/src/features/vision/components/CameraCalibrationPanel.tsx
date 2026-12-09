'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  Crosshair,
  Pause,
  Play,
  Save,
  ScanLine,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Table, Zone } from '@/types/domain';
import { errorMessage } from '@/lib/format';
import { VisionPanel } from './VisionPanel';
import styles from './Vision.module.css';

type Calibration = {
  reference: { capturedAt: string } | null;
  analysisActive: boolean;
  zones: number;
};

type Point = [number, number];

const toSvg = (list: Point[]) =>
  list.map(([x, y]) => x * 1000 + ',' + y * 1000).join(' ');

const center = (list: Point[]): Point => [
  list.reduce((sum, [x]) => sum + x, 0) / list.length,
  list.reduce((sum, [, y]) => sum + y, 0) / list.length,
];

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Calibración de la cámara en tres pasos: foto de referencia elegida por el
 * gerente, zonas de las mesas sobre esa foto y encendido del análisis.
 */
export function CameraCalibrationPanel({ c }: { c: Workspace }) {
  const { api, base, revision, setError } = c;
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [tables, setTables] = useState<Table[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [image, setImage] = useState('');
  const [tableId, setTableId] = useState('');
  const [points, setPoints] = useState<Point[]>([]);
  const [drawing, setDrawing] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      api.request<Calibration>(base + '/vision/calibration'),
      api.request<Table[]>(base + '/tables'),
      api.request<Zone[]>(base + '/zones'),
    ])
      .then(([calibration, tables, zones]) => {
        if (!active) return;
        setCalibration(calibration);
        setTables(tables);
        setZones(zones);
        setTableId((current) => current || tables[0]?.id || '');
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [api, base, revision, setError]);

  const capturedAt = calibration?.reference?.capturedAt;
  useEffect(() => {
    if (!capturedAt) return;
    const controller = new AbortController();
    let url = '';
    void api
      .blob(base + '/vision/calibration/reference', controller.signal)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setImage(url);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, base, capturedAt, setError]);

  const save = useCallback(
    (path: string, method: string, body: unknown, toast: string) =>
      c.run(async () => {
        setCalibration(await c.mutate<Calibration>(path, method, body));
        c.setToast(toast);
      }),
    [c],
  );

  const label = (id: string) => tables.find((t) => t.id === id)?.label ?? id;
  const hasZone = (id: string) => zones.some((z) => z.tableId === id);
  const hasReference = Boolean(capturedAt);
  const active = Boolean(calibration?.analysisActive);

  return (
    <VisionPanel title="Calibrar la cámara" icon={ScanLine}>
      <ol className={styles.steps}>
        <li data-done={hasReference}>
          <h3>1. Foto de referencia</h3>
          <p className={styles.stepHint}>
            Deja la cámara en su lugar definitivo y toma la foto cuando se vean
            bien todas las mesas. Puedes tomar otra cuando quieras.
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={hasReference ? undefined : styles.primary}
              disabled={c.busy}
              onClick={() =>
                void save(
                  '/vision/calibration/reference',
                  'POST',
                  {},
                  'Foto de referencia guardada',
                )
              }
            >
              <Camera aria-hidden />
              {hasReference ? 'Tomar otra foto' : 'Tomar foto de referencia'}
            </button>
          </div>
          {capturedAt && (
            <p className={styles.muted}>
              Foto del {new Date(capturedAt).toLocaleString('es-MX')}
            </p>
          )}
        </li>

        <li data-done={zones.length > 0} data-locked={!hasReference}>
          <h3>2. Zona de cada mesa</h3>
          <p className={styles.stepHint}>
            {hasReference
              ? 'Elige una mesa, pulsa «Marcar zona» y haz clic alrededor de la mesa y sus sillas sobre la foto. Con 3 puntos o más ya puedes guardarla.'
              : 'Primero toma la foto de referencia.'}
          </p>
          {hasReference && (
            <>
              <div className={styles.formGrid}>
                <label>
                  Mesa
                  <select
                    value={tableId}
                    onChange={(event) => {
                      setTableId(event.target.value);
                      setPoints([]);
                    }}
                  >
                    {tables.map((t) => (
                      <option value={t.id} key={t.id}>
                        {t.label}
                        {hasZone(t.id) ? ' · con zona' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <div className={styles.actions}>
                  <button
                    type="button"
                    data-active={drawing}
                    onClick={() => {
                      setDrawing(true);
                      setPoints([]);
                    }}
                  >
                    <Crosshair aria-hidden /> Marcar zona
                  </button>
                  <button
                    type="button"
                    disabled={!points.length}
                    onClick={() => setPoints(points.slice(0, -1))}
                  >
                    <Undo2 aria-hidden /> Deshacer punto
                  </button>
                  <button
                    type="button"
                    className={styles.primary}
                    disabled={c.busy || points.length < 3 || !tableId}
                    onClick={() =>
                      void c.run(async () => {
                        await c.mutate('/zones', 'POST', { tableId, points });
                        setPoints([]);
                        setDrawing(false);
                        c.setToast('Zona de ' + label(tableId) + ' guardada');
                      })
                    }
                  >
                    <Save aria-hidden /> Guardar zona de mesa
                  </button>
                </div>
              </div>
              <div
                className={`vision-scene ${styles.media} ${styles.calibration}`}
              >
                {image && (
                  // Blob privado de la API: no pasa por el optimizador de Next.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt="Foto de referencia de la cámara" />
                )}
                <svg
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  aria-label="Zonas de las mesas sobre la foto de referencia"
                  data-drawing={drawing}
                  onClick={(event) => {
                    if (!drawing || points.length >= 20) return;
                    const rect = event.currentTarget.getBoundingClientRect();
                    setPoints([
                      ...points,
                      [
                        clamp((event.clientX - rect.left) / rect.width),
                        clamp((event.clientY - rect.top) / rect.height),
                      ],
                    ]);
                  }}
                >
                  {zones.map((z) => {
                    const [x, y] = center(z.points);
                    return (
                      <g key={z.id} data-selected={z.tableId === tableId}>
                        <polygon points={toSvg(z.points)} />
                        <text x={x * 1000} y={y * 1000}>
                          {label(z.tableId)}
                        </text>
                      </g>
                    );
                  })}
                  {points.length > 0 && (
                    <polygon data-draft="true" points={toSvg(points)} />
                  )}
                  {points.map(([x, y], index) => (
                    <circle key={index} cx={x * 1000} cy={y * 1000} r={9} />
                  ))}
                </svg>
              </div>
              <p className={styles.muted} role="status">
                {drawing
                  ? `${points.length} puntos para ${label(tableId)}` +
                    (points.length < 3
                      ? `. Faltan ${3 - points.length}.`
                      : '. Ya puedes guardar.')
                  : zones.length
                    ? `${zones.length} mesas con zona.`
                    : 'Aún no hay zonas marcadas.'}
              </p>
              {zones.map((z) => (
                <p key={z.id} className={styles.zoneRow}>
                  <span>{label(z.tableId)}</span>
                  <button
                    type="button"
                    className={styles.danger}
                    disabled={c.busy}
                    onClick={() =>
                      void c.run(async () => {
                        await c.mutate('/zones/' + z.id, 'DELETE');
                        c.setToast(
                          'Zona de ' + label(z.tableId) + ' eliminada',
                        );
                      })
                    }
                  >
                    <Trash2 aria-hidden /> Quitar zona
                  </button>
                </p>
              ))}
            </>
          )}
        </li>

        <li data-done={active} data-locked={!zones.length}>
          <h3>3. Análisis de mesas</h3>
          <p className={styles.stepHint}>
            {active
              ? 'La cámara cuenta clientes y meseros en cada zona cada pocos segundos. Si mueves la cámara, toma otra foto y ajusta las zonas.'
              : 'Cuando las zonas estén listas, inicia el análisis. La cámara toma los cambios sin reiniciarse.'}
          </p>
          <p
            className={styles.liveStatus}
            data-status={active ? 'live' : 'offline'}
            role="status"
          >
            {active ? 'Análisis activo' : 'Análisis en pausa'}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={active ? undefined : styles.primary}
              disabled={c.busy || (!active && !zones.length)}
              onClick={() =>
                void save(
                  '/vision/calibration/analysis',
                  'PUT',
                  { active: !active },
                  active ? 'Análisis en pausa' : 'Análisis iniciado',
                )
              }
            >
              {active ? <Pause aria-hidden /> : <Play aria-hidden />}
              {active ? 'Pausar análisis' : 'Iniciar análisis'}
            </button>
          </div>
        </li>
      </ol>
    </VisionPanel>
  );
}
