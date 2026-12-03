'use client';
import { useEffect, useRef, useState } from 'react';
import type { FloorArea, FloorTable } from '../types';
import type { Table } from '@/types/domain';
import { createFloorScene, type FloorScene } from '../scene';
import { elapsed } from '../elapsed';
import { labels } from '@/config/navigation';
import { serviceSignal } from '../service-signals';

const NO_OPERATIONS: FloorTable[] = [];
export default function FloorCanvas({
  area,
  tables,
  onSelect,
  mode = '2d',
  operations = NO_OPERATIONS,
  now = NaN,
  thresholdSeconds = 120,
  stale = false,
  focusTableId = '',
}: {
  area: FloorArea;
  tables: Table[];
  onSelect: (id: string) => void;
  mode?: '2d' | '3d';
  operations?: FloorTable[];
  now?: number;
  thresholdSeconds?: number;
  stale?: boolean;
  focusTableId?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const selected = useRef(onSelect);
  const clock = useRef(now);
  const commands = useRef<FloorScene | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const labelsVisible = useRef(true);
  const [detailId, setDetailId] = useState(focusTableId);
  const detail = useRef(focusTableId);
  const selectedTable = tables.find((row) => row.id === detailId);
  const selectedOperation = operations.find((row) => row.id === detailId);
  const selectedSignal = selectedTable
    ? serviceSignal(selectedOperation || selectedTable, now, thresholdSeconds)
    : null;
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
          thresholdSeconds,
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
  }, [area, tables, operations, mode, thresholdSeconds]);
  return (
    <div className={'floor-viewport' + (mode === '3d' ? ' is-diorama' : '')}>
      {error ? (
        <p className="note" role="status">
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
              {mode.toUpperCase()} · Distribución manual
            </span>
          </div>
          {stale && (
            <p className="floor-stale" role="status">
              Verificando servicio: las señales del visor pueden ser anteriores.
            </p>
          )}
          <div
            className="actions floor-scene-controls"
            aria-label="Controles del plano"
          >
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
        </>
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
      {!error && (
        <p className="floor-scene-hint">
          {mode === '3d'
            ? 'Arrastra para girar · dos dedos para mover o acercar.'
            : 'Vista superior del área.'}{' '}
          Pulsa una mesa para abrir su ficha.
        </p>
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
      {mode === '3d' && selectedTable && !error && (
        <div
          className="floor-scene-selection"
          role="region"
          aria-label="Detalle visual de mesa"
        >
          <strong>{selectedTable.label}</strong>
          {selectedSignal && (
            <span>
              {selectedSignal.label} · {selectedSignal.detail}
            </span>
          )}
          <span>
            {selectedOperation?.availability === 'blocked'
              ? 'Bloqueada'
              : selectedOperation?.availability === 'cleaning'
                ? 'En limpieza'
                : labels[selectedTable.status] || selectedTable.status}
          </span>
          <span>
            En mesa:{' '}
            {selectedOperation?.activeVisit
              ? elapsed(selectedOperation.activeVisit.openedAt, now)
              : 'Sin visita registrada'}
          </span>
          <span>
            Comensales:{' '}
            {selectedOperation?.activeVisit?.guestCount ?? 'Desconocido'} ·
            Pedidos: {selectedOperation?.activeOrders ?? 'Desconocido'}
          </span>
        </div>
      )}
      {!error && (
        <details className="floor-scene-notes">
          <summary>Sobre la vista y sus datos</summary>
          <p className="floor-help">
            Usa también la lista de mesas con teclado. La escena no tiene
            movimiento automático. Las sillas y el marco son esquemáticos, no
            mobiliario ni paredes medidos por una cámara. Se muestran hasta ocho
            sillas y ocho comensales declarados por mesa; la ficha conserva las
            cantidades completas. ? significa desconocido. Las figuras no son
            personas rastreadas ni indican platillos detectados. Algunas
            etiquetas se ocultan al solaparse: usa el selector para destacar una
            mesa.
          </p>
        </details>
      )}
    </div>
  );
}
