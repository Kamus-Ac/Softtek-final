'use client';
import { useEffect, useRef, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { FloorArea, FloorLayout, Placement } from '../types';
import { errorMessage } from '@/lib/format';

function validate(areas: FloorArea[]) {
  for (const area of areas) {
    for (const table of area.tables) {
      const angle = (table.rotation * Math.PI) / 180;
      const halfX =
        (Math.abs(Math.cos(angle)) * table.width +
          Math.abs(Math.sin(angle)) * table.depth) /
        2;
      const halfZ =
        (Math.abs(Math.sin(angle)) * table.width +
          Math.abs(Math.cos(angle)) * table.depth) /
        2;
      if (
        table.x < halfX ||
        table.x > area.width - halfX ||
        table.z < halfZ ||
        table.z > area.depth - halfZ
      )
        return (
          'La mesa ' +
          table.tableId +
          ' debe quedar dentro de ' +
          area.name +
          ', incluyendo su rotación.'
        );
    }
  }
  return '';
}

export function FloorLayoutEditor({
  initial,
  c,
  onSaved,
  onCancel,
}: {
  initial: FloorLayout;
  c: Workspace;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [areas, setAreas] = useState<FloorArea[]>(() =>
    initial.areas.length
      ? structuredClone(initial.areas)
      : [
          {
            id: 'main',
            name: 'Salón principal',
            width: 10,
            depth: 8,
            tables: [],
          },
        ],
  );
  const [areaId, setAreaId] = useState(areas[0].id);
  const [tableId, setTableId] = useState(areas[0].tables[0]?.tableId || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const dirty = JSON.stringify(areas) !== JSON.stringify(initial.areas);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const area = areas.find((row) => row.id === areaId) || areas[0];
  const placement = area.tables.find((row) => row.tableId === tableId);
  const selectedTable = c.data.tables?.find((row) => row.id === tableId);
  const placed = new Set(
    areas.flatMap((row) => row.tables.map((table) => table.tableId)),
  );
  const available = (c.data.tables || []).filter((row) => !placed.has(row.id));
  const patchArea = (changes: Partial<FloorArea>) =>
    setAreas((rows) =>
      rows.map((row) => (row.id === area.id ? { ...row, ...changes } : row)),
    );
  const patchTable = (changes: Partial<Placement>) =>
    patchArea({
      tables: area.tables.map((row) =>
        row.tableId === tableId ? { ...row, ...changes } : row,
      ),
    });
  const addTable = (id: string) => {
    if (!id) return;
    patchArea({
      tables: [
        ...area.tables,
        {
          tableId: id,
          x: area.width / 2,
          z: area.depth / 2,
          width: 1.2,
          depth: 1.2,
          rotation: 0,
          shape: 'round',
        },
      ],
    });
    setTableId(id);
  };

  return (
    <form
      className="floor-editor"
      aria-label="Editor de distribución"
      aria-busy={saving}
      onSubmit={async (event) => {
        event.preventDefault();
        const problem = validate(areas);
        if (problem) {
          setError(problem);
          return;
        }
        setSaving(true);
        setError('');
        try {
          await c.api.request(c.base + '/floor-layout', {
            method: 'PUT',
            body: JSON.stringify({
              schemaVersion: 1,
              expectedRevision: initial.revision,
              units: 'm',
              areas,
            }),
          });
          c.setToast(
            'Distribución guardada. No se alteraron pedidos ni estados de mesas.',
          );
          c.refresh();
          onSaved();
        } catch (error) {
          setError(errorMessage(error));
        } finally {
          setSaving(false);
        }
      }}
    >
      <h3 ref={heading} tabIndex={-1}>
        Editar distribución
      </h3>
      <p className="floor-help">
        Borrador manual en metros, basado en revisión {initial.revision}.
        Guardar no ocupa ni libera mesas. Comprueba medidas y separación; no se
        detectan automáticamente paredes ni pasillos.
      </p>
      <fieldset disabled={saving || c.offline}>
        <legend>Áreas del restaurante</legend>
        <div className="form-grid">
          <label>
            Área que editas
            <select
              value={area.id}
              onChange={(event) => {
                setAreaId(event.target.value);
                setTableId('');
              }}
            >
              {areas.map((row) => (
                <option value={row.id} key={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Nombre del área
            <input
              required
              maxLength={200}
              value={area.name}
              onChange={(event) => patchArea({ name: event.target.value })}
            />
          </label>
          <label>
            Ancho del área (m)
            <input
              type="number"
              min="2"
              max="100"
              step="0.1"
              required
              value={area.width}
              onChange={(event) =>
                patchArea({ width: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Fondo del área (m)
            <input
              type="number"
              min="2"
              max="100"
              step="0.1"
              required
              value={area.depth}
              onChange={(event) =>
                patchArea({ depth: Number(event.target.value) })
              }
            />
          </label>
        </div>
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={areas.length >= 8}
            onClick={() => {
              const id = 'area-' + crypto.randomUUID().slice(0, 8);
              setAreas([
                ...areas,
                {
                  id,
                  name: 'Área ' + (areas.length + 1),
                  width: 10,
                  depth: 8,
                  tables: [],
                },
              ]);
              setAreaId(id);
              setTableId('');
            }}
          >
            Añadir área
          </button>
          <button
            type="button"
            className="secondary"
            disabled={areas.length === 1}
            onClick={() => {
              setAreas(areas.filter((row) => row.id !== area.id));
              setAreaId(areas.find((row) => row.id !== area.id)!.id);
              setTableId('');
            }}
          >
            Quitar área del plano
          </button>
        </div>
      </fieldset>
      <fieldset disabled={saving || c.offline}>
        <legend>Colocación de mesas</legend>
        <div className="form-grid">
          <label>
            Agregar mesa existente
            <select value="" onChange={(event) => addTable(event.target.value)}>
              <option value="">Selecciona una mesa sin colocar</option>
              {available.map((table) => (
                <option value={table.id} key={table.id}>
                  {table.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mesa que editas
            <select
              value={placement?.tableId || ''}
              onChange={(event) => setTableId(event.target.value)}
            >
              <option value="">Selecciona una mesa del área</option>
              {area.tables.map((table) => (
                <option value={table.tableId} key={table.tableId}>
                  {c.data.tables?.find((row) => row.id === table.tableId)
                    ?.label || table.tableId}
                </option>
              ))}
            </select>
          </label>
        </div>
        {placement && (
          <>
            <div className="form-grid">
              <label>
                Forma
                <select
                  value={placement.shape}
                  onChange={(event) =>
                    patchTable({
                      shape: event.target.value as Placement['shape'],
                      ...(event.target.value === 'round'
                        ? { depth: placement.width }
                        : {}),
                    })
                  }
                >
                  <option value="round">Redonda</option>
                  <option value="rectangle">Rectangular</option>
                </select>
              </label>
              {(
                [
                  ['x', 'Centro X (m)', 0, 100],
                  ['z', 'Centro Z (m)', 0, 100],
                  ['width', 'Ancho de mesa (m)', 0.3, 10],
                  ['depth', 'Fondo de mesa (m)', 0.3, 10],
                  ['rotation', 'Rotación (grados)', 0, 359.9],
                ] as const
              ).map(([field, label, min, max]) => (
                <label key={field}>
                  {label}
                  <input
                    type="number"
                    required
                    step="0.1"
                    min={min}
                    max={max}
                    disabled={field === 'depth' && placement.shape === 'round'}
                    value={placement[field]}
                    onChange={(event) =>
                      patchTable({
                        [field]: Number(event.target.value),
                        ...(field === 'width' && placement.shape === 'round'
                          ? { depth: Number(event.target.value) }
                          : {}),
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="floor-help">
              Capacidad del catálogo: {selectedTable?.seats ?? 'no disponible'}{' '}
              personas. Cambiar capacidad se guarda por separado, no forma parte
              del borrador geométrico.
            </p>
            <div className="actions">
              {selectedTable && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    c.setModal({ kind: 'table', table: selectedTable })
                  }
                >
                  Editar capacidad de mesa
                </button>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  patchArea({
                    tables: area.tables.filter(
                      (row) => row.tableId !== tableId,
                    ),
                  });
                  setTableId('');
                }}
              >
                Quitar colocación
              </button>
            </div>
          </>
        )}
        <p className="floor-help">
          {placed.size} mesas colocadas. Quitar una colocación o área no elimina
          mesas, visitas ni pedidos.
        </p>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error} El borrador sigue aquí; no se descartó.
        </p>
      )}
      <div className="actions">
        <button
          type="submit"
          className="primary"
          disabled={saving || c.offline}
        >
          {saving ? 'Guardando distribución…' : 'Guardar distribución'}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={saving}
          onClick={onCancel}
        >
          Descartar borrador
        </button>
      </div>
    </form>
  );
}
