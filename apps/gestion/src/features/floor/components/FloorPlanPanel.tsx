'use client';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { Box, Eye, EyeOff, Grid2X2, MapPin, Pencil } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { useFloorLayout } from '../hooks/use-floor-layout';
import { manager } from '@/config/navigation';
import type { FloorLayout, FloorState } from '../types';
import { automaticLayout } from '../occupancy';

const FloorCanvas = dynamic(() => import('./FloorCanvas'), {
  ssr: false,
  loading: () => (
    <LoadingState
      title="Preparando el visor del salón"
      description="Estamos dibujando la distribución de las mesas."
      shape="canvas"
    />
  ),
});
const FloorLayoutEditor = dynamic(
  () =>
    import('./FloorLayoutEditor').then((module) => module.FloorLayoutEditor),
  {
    loading: () => (
      <LoadingState
        title="Abriendo el editor del plano"
        description="Estamos preparando el área para colocar o mover mesas."
        shape="canvas"
      />
    ),
  },
);

export function FloorPlanPanel({
  c,
  onSelect,
  operations,
  now,
  thresholdSeconds = 120,
  stale = false,
  recommendedId,
}: {
  c: Workspace;
  onSelect: (id: string) => void;
  operations?: FloorState;
  now?: number;
  thresholdSeconds?: number;
  stale?: boolean;
  recommendedId?: string;
}) {
  const [show, setShow] = useState(false);
  const [areaId, setAreaId] = useState('');
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [focusTableId, setFocusTableId] = useState('');
  const [editing, setEditing] = useState<FloorLayout | null>(null);
  const result = useFloorLayout(c);
  const tables = useMemo(
    () => operations?.tables || c.data.tables || [],
    [operations, c.data.tables],
  );
  // Sin distribución guardada, 2D y 3D usan una cuadrícula provisional con
  // todas las mesas; la gerencia puede editarla y guardarla como definitiva.
  const empty = !!result.layout && !result.layout.areas.length;
  // Memorizado: un área nueva en cada render reiniciaría el visor.
  const automatic = useMemo(
    () => (empty ? automaticLayout(tables) : null),
    [empty, tables],
  );
  const layout = automatic || result.layout;
  const area =
    layout?.areas.find((row) => row.id === areaId) || layout?.areas[0];
  const recommendationArea = layout?.areas.find((row) =>
    row.tables.some((table) => table.tableId === recommendedId),
  );
  return (
    <section
      className="floor-plan-panel"
      aria-label="Distribución del restaurante"
    >
      <div className="actions">
        {!editing && (
          <button
            className="floor-primary floor-icon-button"
            disabled={!recommendationArea || stale}
            onClick={() => {
              setAreaId(recommendationArea!.id);
              setMode('3d');
              setShow(true);
              setFocusTableId(recommendedId!);
            }}
          >
            <MapPin aria-hidden="true" /> Ubicar siguiente en 3D
          </button>
        )}
        {manager(c.session!.user.role) && !editing && (
          <button
            className="secondary floor-icon-button"
            disabled={
              c.offline ||
              c.loading ||
              result.loading ||
              !result.layout ||
              !!result.error
            }
            onClick={() => setEditing(structuredClone(layout!))}
          >
            <Pencil aria-hidden="true" /> Editar distribución
          </button>
        )}
        <button
          className="secondary floor-icon-button"
          aria-pressed={show}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {(show ? 'Ocultar plano ' : 'Mostrar plano ') + mode.toUpperCase()}
        </button>
        {show && !editing && (
          <div className="actions" aria-label="Vista del plano">
            <button
              className="secondary floor-icon-button"
              aria-pressed={mode === '2d'}
              onClick={() => setMode('2d')}
            >
              <Grid2X2 aria-hidden="true" /> Vista 2D
            </button>
            <button
              className="secondary floor-icon-button"
              aria-pressed={mode === '3d'}
              onClick={() => setMode('3d')}
            >
              <Box aria-hidden="true" /> Vista 3D
            </button>
          </div>
        )}
        <span className="floor-help">
          La lista de mesas siempre permanece disponible.
        </span>
      </div>
      {editing && (
        <FloorLayoutEditor
          initial={editing}
          c={c}
          onSaved={() => {
            setEditing(null);
            setShow(true);
          }}
          onCancel={() => {
            setEditing(null);
            c.refresh();
          }}
        />
      )}
      {show && !editing && (
        <>
          {result.loading && !c.offline && (
            <LoadingState
              title="Consultando la distribución del salón"
              shape={area ? undefined : 'canvas'}
            />
          )}
          {result.error && (
            <Notice
              tone="error"
              title="No se pudo abrir el plano del salón"
              action={{ label: 'Reintentar plano', onClick: c.refresh }}
            >
              {result.error} Puedes seguir consultando el listado de mesas.
            </Notice>
          )}
          {c.offline ? (
            <p className="note">
              Sin conexión: consulta la lista guardada. El plano requiere una
              consulta válida.
            </p>
          ) : area ? (
            <>
              <label className="floor-area-select">
                Área del plano
                <select
                  value={area.id}
                  onChange={(event) => setAreaId(event.target.value)}
                >
                  {layout!.areas.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              <FloorCanvas
                key={area.id + '/' + mode + '/' + focusTableId}
                area={area}
                tables={tables}
                operations={operations?.tables}
                now={now}
                thresholdSeconds={thresholdSeconds}
                stale={stale}
                focusTableId={focusTableId}
                mode={mode}
                onSelect={onSelect}
              />
              <p className="floor-help">
                {automatic
                  ? 'Distribución automática: aún no se ha guardado un plano. Usa Editar distribución para colocar las mesas como en el salón.'
                  : 'Distribución configurada manualmente · revisión ' +
                    result.layout!.revision +
                    '. Las mesas sin colocación siguen en la lista.'}
              </p>
            </>
          ) : (
            !result.loading &&
            !result.error && (
              <p className="note">
                Todavía no hay una distribución configurada. No se ha
                reconstruido un plano con la cámara. Usa la lista de mesas.
              </p>
            )
          )}
        </>
      )}
    </section>
  );
}
