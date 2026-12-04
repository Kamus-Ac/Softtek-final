'use client';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { service } from '@/config/navigation';
import { useFloorState } from '../hooks/use-floor-state';
import { elapsed } from '../elapsed';
import { TableControlPanel } from './TableControlPanel';
import { MealProgressControls } from './MealProgressControls';
import { PlaceServiceControls } from './PlaceServiceControls';

export function TableVisitPanel({
  c,
  tableId,
}: {
  c: Workspace;
  tableId: string;
}) {
  const snapshot = useFloorState(c);
  const table = snapshot.state?.tables.find((row) => row.id === tableId);
  const visit = table?.activeVisit;
  return (
    <section
      className="table-visit-panel"
      aria-label="Visita y tiempos de mesa"
    >
      <h3>Visita y tiempos</h3>
      {snapshot.loading && <p role="status">Consultando visita…</p>}
      {snapshot.error && (
        <p className="error" role="alert">
          No se pudo actualizar la visita: {snapshot.error}
        </p>
      )}
      {table ? (
        <>
          <TableControlPanel
            c={c}
            table={table}
            key={table.id + '/' + table.controlRevision}
          />
          <MealProgressControls
            c={c}
            table={table}
            disabled={snapshot.loading || !!snapshot.error || snapshot.expired}
          />
          <PlaceServiceControls
            c={c}
            table={table}
            disabled={snapshot.loading || !!snapshot.error || snapshot.expired}
          />
          <dl className="visit-stats">
            <div>
              <dt>Tiempo en mesa</dt>
              <dd>
                {table.status === 'free'
                  ? 'Sin visita activa'
                  : elapsed(visit?.openedAt || table.occupiedAt, snapshot.now)}
              </dd>
            </div>
            <div>
              <dt>
                {visit?.firstServiceAt
                  ? 'Desde última atención'
                  : 'Espera de primera atención'}
              </dt>
              <dd>
                {table.status === 'free'
                  ? 'Sin visita activa'
                  : elapsed(
                      visit?.firstServiceAt
                        ? table.lastServiceAt
                        : visit?.openedAt,
                      snapshot.now,
                    )}
              </dd>
            </div>
            <div>
              <dt>Comensales declarados</dt>
              <dd>
                {visit?.guestCount === null || visit?.guestCount === undefined
                  ? 'Desconocido'
                  : visit.guestCount}
              </dd>
            </div>
            <div>
              <dt>Origen del conteo</dt>
              <dd>
                {visit?.guestSource === 'manual'
                  ? 'Declaración manual'
                  : visit?.guestSource === 'reservation'
                    ? 'Reserva declarada'
                    : 'Sin registro'}
              </dd>
            </div>
          </dl>
          <p className="floor-help">
            Contadores estimados desde fechas SQL y reloj del servidor. Recargar
            no reinicia la visita. Capacidad no equivale a comensales presentes;
            no es un conteo de cámara.
          </p>
          {visit && service(c.session!.user.role) && (
            <form
              key={visit.id + '/' + visit.guestUpdatedAt}
              className="guest-form"
              onSubmit={(event) => {
                event.preventDefault();
                const input = String(
                  new FormData(event.currentTarget).get('guestCount') || '',
                ).trim();
                void c.run(async () => {
                  await c.mutate('/floor-visits/' + visit.id, 'PATCH', {
                    guestCount: input === '' ? null : Number(input),
                  });
                  c.setToast('Conteo declarado guardado');
                });
              }}
            >
              <label>
                Registrar comensales declarados
                <input
                  name="guestCount"
                  type="number"
                  min="0"
                  max={table.seats}
                  step="1"
                  defaultValue={visit.guestCount ?? ''}
                  disabled={c.busy || c.offline}
                />
              </label>
              <small>
                Vacío significa desconocido. Cero solo si lo declaras
                expresamente.
              </small>
              <button type="submit" disabled={c.busy || c.offline}>
                Guardar conteo declarado
              </button>
            </form>
          )}
        </>
      ) : (
        !snapshot.loading && (
          <p className="floor-help">
            No hay una consulta válida de visita; no se inventan fechas ni
            conteos.
          </p>
        )
      )}
    </section>
  );
}
