import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { service } from '@/config/navigation';
import type { FloorTable, PlaceObservation, PlaceStatus } from '../types';

export const placeLabels: Record<PlaceStatus, string> = {
  waiting: 'Esperando comida',
  eating: 'Comiendo',
  finished: 'Terminó · plato vacío',
  dirty: 'Plato por recoger',
  clear: 'Plato retirado',
};
export function PlaceServiceControls({
  c,
  table,
  disabled = false,
}: {
  c: Workspace;
  table: FloorTable;
  disabled?: boolean;
}) {
  const visit = table.activeVisit;
  if (!visit || !service(c.session!.user.role)) return null;
  const count = visit.guestCount;
  const visual = visit.visual;
  const places = visual?.places || [];
  const dirty = places.filter((row) => row.state === 'dirty');
  const canDish = table.serviceOrders?.some((row) => row.status === 'served');
  const save = (next: PlaceObservation[]) =>
    void c.run(async () => {
      try {
        await c.mutate('/floor-visits/' + visit.id + '/places', 'PUT', {
          expectedRevision: visual?.revision || 0,
          places: next,
        });
        c.setToast('Observación de lugares guardada');
      } catch (error) {
        c.refresh();
        throw error;
      }
    });
  return (
    <details className="place-service-controls">
      <summary>Lugares y platos · observación manual</summary>
      <p>
        Registra solo lo que observaste. Un lugar es una posición esquemática,
        no una persona identificada. No entrega pedidos ni cambia la cuenta.
      </p>
      {count == null ? (
        <p>
          Declara primero cuántos comensales hay para habilitar los lugares.
        </p>
      ) : count === 0 ? (
        <p>No hay comensales declarados.</p>
      ) : (
        <div
          className="place-observation-grid"
          aria-label="Observaciones por lugar"
        >
          {Array.from({ length: count }, (_, index) => index + 1).map(
            (place) => (
              <label key={place}>
                Lugar {place}
                <select
                  value={places.find((row) => row.place === place)?.state || ''}
                  disabled={disabled || c.offline || c.busy}
                  onChange={(event) =>
                    save([
                      ...places.filter((row) => row.place !== place),
                      ...(event.target.value
                        ? [{ place, state: event.target.value as PlaceStatus }]
                        : []),
                    ])
                  }
                >
                  <option value="">No observado</option>
                  {(Object.entries(placeLabels) as [PlaceStatus, string][]).map(
                    ([state, label]) => (
                      <option
                        key={state}
                        value={state}
                        disabled={
                          !canDish &&
                          ['eating', 'finished', 'dirty'].includes(state)
                        }
                      >
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </label>
            ),
          )}
        </div>
      )}
      {!!dirty.length && (
        <button
          className="secondary"
          disabled={disabled || c.offline || c.busy}
          onClick={() =>
            save(
              places.map((row) =>
                row.state === 'dirty' ? { ...row, state: 'clear' } : row,
              ),
            )
          }
        >
          Confirmar platos recogidos · {dirty.length}
        </button>
      )}
      {visual && (
        <p className="floor-help">
          Observación manual ·{' '}
          {new Date(visual.updatedAt).toLocaleString('es-MX', {
            timeZone: 'America/Mexico_City',
          })}{' '}
          · CDMX. El 3D muestra hasta ocho lugares; aquí se conservan todos.
        </p>
      )}
    </details>
  );
}
