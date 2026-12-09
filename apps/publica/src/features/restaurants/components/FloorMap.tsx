'use client';
import type { CSSProperties } from 'react';
import type { FloorArea, LiveTable } from '@/types/domain';

/** Cómo se pinta cada mesa en el mapa público. */
export type MapTableState =
  | 'free' // libre ahora; elegirla consulta disponibilidad
  | 'available' // disponible para el horario consultado
  | 'selected'
  | 'occupied' // con clientes ahora (aforo en vivo)
  | 'taken'; // reservada, pequeña para el grupo o bloqueada

const STATE_TEXT: Record<MapTableState, string> = {
  free: 'libre',
  available: 'disponible',
  selected: 'seleccionada',
  occupied: 'ocupada',
  taken: 'no disponible',
};

/** «Mesa 4» → «4»; «Terraza 2» → «T2»; lo demás, sus primeras letras. */
export function shortLabel(label: string) {
  const number = label.match(/(\d+)\s*$/)?.[1];
  if (!number) return label.slice(0, 3);
  return /^mesa\b/i.test(label) ? number : label[0].toUpperCase() + number;
}

function TableButton({
  table,
  state,
  style,
  round,
  onPick,
}: {
  table: LiveTable;
  state: MapTableState;
  style?: CSSProperties;
  round?: boolean;
  onPick: (id: string) => void;
}) {
  const pickable = state === 'free' || state === 'available';
  return (
    <button
      type="button"
      className={'go-table is-' + state + (round ? ' is-round' : '')}
      style={style}
      disabled={!pickable && state !== 'selected'}
      aria-pressed={state === 'selected'}
      aria-label={
        table.label + ', ' + table.seats + ' personas, ' + STATE_TEXT[state]
      }
      title={table.label + ' · ' + table.seats + ' personas'}
      onClick={() => onPick(table.id)}
    >
      <span>{shortLabel(table.label)}</span>
    </button>
  );
}

/**
 * Mapa de mesas del perfil público. Usa el plano que el restaurante dibujó en
 * Gestión (Mesas › Plano); si aún no tiene, acomoda las mesas en cuadrícula.
 * En 3D es el mismo plano inclinado: no hay un modelo aparte que mantener.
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
  const byId = new Map(tables.map((t) => [t.id, t]));
  const placed = new Set(areas.flatMap((a) => a.tables.map((p) => p.tableId)));
  const loose = tables.filter((t) => !placed.has(t.id));
  if (!tables.length)
    return (
      <p className="go-map-empty">
        Este restaurante aún no registra sus mesas.
      </p>
    );
  return (
    <div className={'go-map is-' + view}>
      {areas
        .filter((area) => area.tables.some((p) => byId.has(p.tableId)))
        .map((area) => (
          <section
            key={area.id}
            className="go-area"
            aria-label={area.name}
            style={{ aspectRatio: area.width + ' / ' + area.depth }}
          >
            <span className="go-area-name">{area.name}</span>
            {area.tables.map((p) => {
              const table = byId.get(p.tableId);
              if (!table) return null;
              return (
                <TableButton
                  key={p.tableId}
                  table={table}
                  state={stateOf(table)}
                  round={p.shape === 'round'}
                  onPick={onPick}
                  style={{
                    ['--rot' as string]: p.rotation + 'deg',
                    position: 'absolute',
                    left: (100 * p.x) / area.width + '%',
                    top: (100 * p.z) / area.depth + '%',
                    width: (100 * p.width) / area.width + '%',
                    height: (100 * p.depth) / area.depth + '%',
                    transform:
                      'translate(-50%, -50%) rotate(' + p.rotation + 'deg)',
                  }}
                />
              );
            })}
          </section>
        ))}
      {loose.length ? (
        <section className="go-area is-grid" aria-label="Mesas">
          {loose.map((table) => (
            <TableButton
              key={table.id}
              table={table}
              state={stateOf(table)}
              onPick={onPick}
            />
          ))}
        </section>
      ) : null}
    </div>
  );
}
