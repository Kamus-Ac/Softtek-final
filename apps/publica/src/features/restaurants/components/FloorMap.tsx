'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Focus, Maximize, Minimize, Tag, ZoomIn, ZoomOut } from 'lucide-react';
import type { FloorArea, LiveTable, Table } from '@/types/domain';
import {
  createFloorScene,
  type FloorCamera,
  type FloorScene,
} from '@/features/floor-scene/scene';
import {
  automaticArea,
  occupancyColors,
  type Occupancy,
} from '@/features/floor-scene/occupancy';

/** Cómo se pinta cada mesa en el mapa público. */
export type MapTableState =
  | 'free' // libre ahora; elegirla consulta disponibilidad
  | 'available' // disponible para el horario consultado
  | 'selected'
  | 'occupied' // con clientes ahora (aforo en vivo)
  | 'taken'; // reservada, pequeña para el grupo o bloqueada

/**
 * Mismos colores que el plano de Gestión (`occupancyColors`): verde libre,
 * ámbar ocupada y gris no disponible. «Tu mesa» usa el azul de Zomak-Go.
 */
export const mapStateColors: Record<MapTableState, string> = {
  free: occupancyColors.free,
  available: occupancyColors.free,
  selected: '#6792ff',
  occupied: occupancyColors.occupied,
  taken: occupancyColors.blocked,
};

const STATE_TEXT: Record<MapTableState, string> = {
  free: 'Libre',
  available: 'Disponible',
  selected: 'Tu mesa',
  occupied: 'Ocupada',
  taken: 'No disponible',
};

const pickable = (state: MapTableState) =>
  state === 'free' || state === 'available' || state === 'selected';

/** «Mesa 4» → «4»; «Terraza 2» → «T2»; lo demás, sus primeras letras. */
export function shortLabel(label: string) {
  const number = label.match(/(\d+)\s*$/)?.[1];
  if (!number) return label.slice(0, 3);
  return /^mesa\b/i.test(label) ? number : label[0].toUpperCase() + number;
}

/** Ocupación pública: solo lo que Zomak-Go puede mostrar, sin datos de servicio. */
function publicOccupancy(state: MapTableState): Occupancy {
  return {
    kind:
      state === 'occupied'
        ? 'occupied'
        : state === 'taken'
          ? 'blocked'
          : 'free',
    label: STATE_TEXT[state],
    short: STATE_TEXT[state],
    color: mapStateColors[state],
    reservation: null,
  };
}

/** Las mesas que el restaurante no colocó en su plano van en un área automática. */
function mapAreas(tables: LiveTable[], areas: FloorArea[]): FloorArea[] {
  const ids = new Set(tables.map((t) => t.id));
  const drawn = areas.filter((area) =>
    area.tables.some((p) => ids.has(p.tableId)),
  );
  const placed = new Set(drawn.flatMap((a) => a.tables.map((p) => p.tableId)));
  const loose = automaticArea(tables.filter((t) => !placed.has(t.id)));
  if (loose)
    drawn.push({
      ...loose,
      name: drawn.length ? 'Otras mesas' : 'Salón',
    });
  return drawn;
}

/**
 * Mapa de mesas del perfil público. Es el mismo visor 2D/3D del plano de
 * Gestión (`features/floor-scene`, copia sincronizada de
 * `apps/gestion/src/features/floor`) alimentado solo con datos públicos:
 * mesas, asientos, plano y libre/ocupada. Sin comensales, pedidos ni avisos
 * de servicio.
 */
export function FloorMap({
  tables,
  areas,
  stateOf,
  view,
  onPick,
}: {
  tables: LiveTable[];
  areas: FloorArea[];
  stateOf: (table: LiveTable) => MapTableState;
  view: '2d' | '3d';
  onPick: (id: string) => void;
}) {
  const states = tables.map((t) => stateOf(t));
  // El aforo se refresca cada pocos segundos: solo se reconstruye la escena
  // cuando cambia algo visible.
  const signature = JSON.stringify([tables, areas, states]);
  const scene = useMemo(() => {
    const [rows, drawn, paint] = JSON.parse(signature) as [
      LiveTable[],
      FloorArea[],
      MapTableState[],
    ];
    const stateById = new Map(rows.map((t, i) => [t.id, paint[i]]));
    const sceneTables: Table[] = rows.map((t) => ({
      id: t.id,
      label: t.label,
      seats: t.seats,
      status: t.status === 'occupied' ? 'occupied' : 'free',
    }));
    return {
      tables: sceneTables,
      areas: mapAreas(rows, drawn),
      stateById,
    };
  }, [signature]);
  const [areaId, setAreaId] = useState('');
  const area =
    scene.areas.find((row) => row.id === areaId) || scene.areas[0] || null;

  if (!tables.length || !area)
    return (
      <p className="go-map-empty">
        Este restaurante aún no registra sus mesas.
      </p>
    );
  return (
    <div className="go-map">
      {scene.areas.length > 1 ? (
        <div className="go-area-tabs" role="group" aria-label="Área del plano">
          {scene.areas.map((row) => (
            <button
              key={row.id}
              type="button"
              aria-pressed={row.id === area.id}
              onClick={() => setAreaId(row.id)}
            >
              {row.name}
            </button>
          ))}
        </div>
      ) : null}
      <FloorViewport
        key={area.id + '/' + view}
        area={area}
        tables={scene.tables}
        stateById={scene.stateById}
        mode={view}
        picked={tables.find((t, i) => states[i] === 'selected') || null}
        onPick={(id) => {
          const state = scene.stateById.get(id);
          if (state && pickable(state)) onPick(id);
        }}
      />
      <details className="go-map-list">
        <summary>Ver mesas en lista</summary>
        <div className="go-area is-grid" aria-label="Mesas">
          {tables.map((table, i) => (
            <TableButton
              key={table.id}
              table={table}
              state={states[i]}
              onPick={onPick}
            />
          ))}
        </div>
      </details>
    </div>
  );
}

function TableButton({
  table,
  state,
  onPick,
}: {
  table: LiveTable;
  state: MapTableState;
  onPick: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className={'go-table is-' + state}
      disabled={!pickable(state)}
      aria-pressed={state === 'selected'}
      aria-label={
        table.label +
        ', ' +
        table.seats +
        ' personas, ' +
        STATE_TEXT[state].toLowerCase()
      }
      title={table.label + ' · ' + table.seats + ' personas'}
      onClick={() => onPick(table.id)}
    >
      <span>{shortLabel(table.label)}</span>
    </button>
  );
}

/** Mismo visor y controles que `FloorCanvas` de Gestión, en modo público. */
function FloorViewport({
  area,
  tables,
  stateById,
  mode,
  picked,
  onPick,
}: {
  area: FloorArea;
  tables: Table[];
  stateById: Map<string, MapTableState>;
  mode: '2d' | '3d';
  picked: LiveTable | null;
  onPick: (id: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const commands = useRef<FloorScene | null>(null);
  const pick = useRef(onPick);
  // Elegir una mesa repinta la escena sin perder el giro ni el zoom.
  const lastCamera = useRef<FloorCamera | null>(null);
  const labelsVisible = useRef(true);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);
  useEffect(() => {
    const changed = () =>
      setExpanded(document.fullscreenElement === viewport.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  useEffect(() => {
    let engine: FloorScene | null = null;
    const timer = window.setTimeout(() => {
      if (!canvas.current) return;
      try {
        engine = createFloorScene({
          canvas: canvas.current,
          area,
          tables,
          mode,
          operations: [],
          serviceProps: false,
          occupancyOf: (table) =>
            publicOccupancy(stateById.get(table.id) || 'taken'),
          initialCamera: lastCamera.current,
          // «Tu mesa» pulsa con anillo y marcador para que se note la elección.
          highlightTableId:
            [...stateById].find(([, state]) => state === 'selected')?.[0] || '',
          highlightColor: mapStateColors.selected,
          // Ocupadas o no disponibles: capa roja, no se pueden elegir.
          blockedTableIds: [...stateById]
            .filter(([, state]) => !pickable(state))
            .map(([id]) => id),
          onSelect: (id) => pick.current(id),
          onLost: () =>
            setError(
              'Se perdió el contexto gráfico. Usa la lista de mesas para elegir.',
            ),
        });
        commands.current = engine;
        engine.labels(labelsVisible.current);
        engine.motion(true);
        setError('');
        setReady(true);
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message.replace(
                'Usa la lista de mesas para consultar y operar.',
                'Usa la lista de mesas para elegir.',
              )
            : 'No se pudo iniciar el plano. Usa la lista de mesas.',
        );
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (engine) lastCamera.current = engine.camera();
      commands.current = null;
      engine?.dispose();
    };
  }, [area, tables, stateById, mode]);
  return (
    <div
      ref={viewport}
      className={'floor-viewport' + (mode === '3d' ? ' is-diorama' : '')}
    >
      {error ? (
        <p className="go-map-empty" role="status">
          {error}
        </p>
      ) : (
        <>
          <div className="floor-scene-heading">
            <div>
              <span>
                {mode === '3d' ? 'MAQUETA INTERACTIVA' : 'VISTA SUPERIOR'}
              </span>
              <strong>{area.name}</strong>
            </div>
            <span className="floor-scene-badge">
              {mode.toUpperCase()} ·{' '}
              {area.id === 'auto'
                ? 'Distribución automática'
                : 'Plano del restaurante'}
            </span>
          </div>
          <div
            className="floor-scene-controls"
            aria-label="Controles del plano"
          >
            {mode === '3d' && (
              <button
                type="button"
                onClick={() =>
                  void (async () => {
                    try {
                      if (document.fullscreenElement === viewport.current)
                        await document.exitFullscreen();
                      else await viewport.current?.requestFullscreen();
                    } catch {
                      setNotice(
                        'No se pudo ampliar. Puedes seguir usando el zoom.',
                      );
                    }
                  })()
                }
              >
                {expanded ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
                {expanded ? 'Salir de pantalla completa' : 'Ampliar sala'}
              </button>
            )}
            <button type="button" onClick={() => commands.current?.zoom(1.2)}>
              <ZoomIn aria-hidden /> Acercar
            </button>
            <button
              type="button"
              onClick={() => commands.current?.zoom(1 / 1.2)}
            >
              <ZoomOut aria-hidden /> Alejar
            </button>
            <button type="button" onClick={() => commands.current?.reset()}>
              <Focus aria-hidden /> Centrar
            </button>
            <button
              type="button"
              aria-pressed={showLabels}
              onClick={() => {
                const next = !showLabels;
                labelsVisible.current = next;
                setShowLabels(next);
                commands.current?.labels(next);
              }}
            >
              <Tag aria-hidden /> {showLabels ? 'Ocultar nombres' : 'Nombres'}
            </button>
          </div>
        </>
      )}
      <div className="go-map-stage">
        {picked && !error ? (
          <p className="go-map-pick" role="status" key={picked.id}>
            <span aria-hidden>✓</span> Tu mesa: <strong>{picked.label}</strong>{' '}
            · {picked.seats} personas
          </p>
        ) : null}
        <canvas
          ref={canvas}
          className={'floor-canvas' + (mode === '3d' ? ' is-3d' : '')}
          role="img"
          aria-label={
            (mode === '3d' ? 'Plano 3D de ' : 'Plano superior de ') + area.name
          }
          data-ready={ready}
          hidden={!!error}
        />
      </div>
      {!error && (
        <p className="floor-scene-hint">
          {mode === '3d'
            ? 'Arrastra para girar · dos dedos para mover o acercar.'
            : 'Vista superior del salón.'}{' '}
          Pulsa una mesa libre para elegirla.
        </p>
      )}
      {notice ? (
        <p role="status" className="floor-scene-hint">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
