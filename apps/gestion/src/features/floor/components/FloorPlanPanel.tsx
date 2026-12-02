'use client';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { useFloorLayout } from '../hooks/use-floor-layout';

const FloorCanvas = dynamic(() => import('./FloorCanvas'), {
  ssr: false,
  loading: () => <p role="status">Cargando visor de plano…</p>,
});

export function FloorPlanPanel({
  c,
  onSelect,
}: {
  c: Workspace;
  onSelect: (id: string) => void;
}) {
  const [show, setShow] = useState(false);
  const [areaId, setAreaId] = useState('');
  const result = useFloorLayout(c);
  const area =
    result.layout?.areas.find((row) => row.id === areaId) ||
    result.layout?.areas[0];
  return (
    <section
      className="floor-plan-panel"
      aria-label="Distribución del restaurante"
    >
      <div className="actions">
        <button
          className="secondary"
          aria-pressed={show}
          onClick={() => setShow(!show)}
        >
          {show ? 'Ocultar plano 2D' : 'Mostrar plano 2D'}
        </button>
        <span className="floor-help">
          La lista de mesas siempre permanece disponible.
        </span>
      </div>
      {show && (
        <>
          {result.loading && <p role="status">Consultando distribución…</p>}
          {result.error && (
            <p className="error" role="alert">
              {result.error}{' '}
              <button className="secondary" onClick={c.refresh}>
                Reintentar plano
              </button>
            </p>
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
                  {result.layout!.areas.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              <FloorCanvas
                area={area}
                tables={c.data.tables || []}
                onSelect={onSelect}
              />
              <p className="floor-help">
                Distribución configurada manualmente · revisión{' '}
                {result.layout!.revision}. Las mesas sin colocación siguen en la
                lista.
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
