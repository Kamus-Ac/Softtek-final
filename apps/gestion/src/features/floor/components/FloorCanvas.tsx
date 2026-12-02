'use client';
import { useEffect, useRef, useState } from 'react';
import type { FloorArea, FloorTable } from '../types';
import type { Table } from '@/types/domain';
import { createFloorScene, type FloorScene } from '../scene';

const NO_OPERATIONS: FloorTable[] = [];
export default function FloorCanvas({
  area,
  tables,
  onSelect,
  mode = '2d',
  operations = NO_OPERATIONS,
  now = NaN,
}: {
  area: FloorArea;
  tables: Table[];
  onSelect: (id: string) => void;
  mode?: '2d' | '3d';
  operations?: FloorTable[];
  now?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const selected = useRef(onSelect);
  const clock = useRef(now);
  const commands = useRef<FloorScene | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const labelsVisible = useRef(true);
  const [detailId, setDetailId] = useState('');
  const detail = useRef('');
  useEffect(() => {
    selected.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    clock.current = now;
    commands.current?.time(now);
  }, [now]);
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
          operations,
          onSelect: (id) => selected.current(id),
          onLost: () =>
            setError(
              'Se perdió el contexto gráfico. Usa la lista de mesas o vuelve a abrir el plano.',
            ),
        });
        commands.current = engine;
        engine.time(clock.current);
        engine.labels(labelsVisible.current);
        engine.detail(detail.current);
        setError('');
        setReady(true);
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : 'No se pudo iniciar el visor. Usa la lista de mesas.',
        );
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      commands.current = null;
      engine?.dispose();
    };
  }, [area, tables, operations, mode]);
  return (
    <div className="floor-viewport">
      {error ? (
        <p className="note" role="status">
          {error}
        </p>
      ) : (
        <>
          <div className="actions" aria-label="Controles del plano">
            <button
              className="secondary"
              onClick={() => commands.current?.zoom(1.2)}
            >
              Acercar plano
            </button>
            <button
              className="secondary"
              onClick={() => commands.current?.zoom(1 / 1.2)}
            >
              Alejar plano
            </button>
            <button
              className="secondary"
              onClick={() => commands.current?.reset()}
            >
              Centrar plano
            </button>
            <button
              className="secondary"
              aria-pressed={showLabels}
              onClick={() => {
                const next = !showLabels;
                labelsVisible.current = next;
                setShowLabels(next);
                commands.current?.labels(next);
              }}
            >
              {showLabels ? 'Ocultar etiquetas' : 'Mostrar etiquetas'}
            </button>
          </div>
          <p className="floor-help">
            {mode === '3d'
              ? 'Vista 3D: arrastra para girar, usa dos dedos para zoom o mover. Sin animación automática; también funciona con reducción de movimiento.'
              : 'Vista superior.'}{' '}
            Pulsa una mesa para consultar pedido y tiempos, o usa la lista con
            teclado.
          </p>
          {mode === '3d' && (
            <p className="floor-help">
              Figuras esquemáticas de comensales declarados, máximo ocho por
              mesa. La etiqueta conserva el conteo completo; ? significa
              desconocido. No son personas rastreadas ni una reconstrucción por
              cámara.
            </p>
          )}
        </>
      )}
      {mode === '3d' && !error && (
        <label className="floor-area-select">
          Globo informativo de mesa
          <select
            aria-label="Globo informativo de mesa"
            value={detailId}
            disabled={!showLabels}
            onChange={(event) => {
              const id = event.target.value;
              detail.current = id;
              setDetailId(id);
              commands.current?.detail(id);
            }}
          >
            <option value="">Solo nombres, sin globos</option>
            {area.tables.map((placement) => (
              <option key={placement.tableId} value={placement.tableId}>
                {tables.find((row) => row.id === placement.tableId)?.label ||
                  placement.tableId}
              </option>
            ))}
          </select>
        </label>
      )}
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
  );
}
