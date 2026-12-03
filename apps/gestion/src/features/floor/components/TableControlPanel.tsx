'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { User } from '@/types/domain';
import type { FloorTable } from '../types';
import { manager, service } from '@/config/navigation';
import { errorMessage } from '@/lib/format';

function WaiterAssignment({ c, table }: { c: Workspace; table: FloorTable }) {
  const [users, setUsers] = useState<User[]>();
  const [error, setError] = useState('');
  const { api, base } = c;
  useEffect(() => {
    const controller = new AbortController();
    void api
      .request<User[]>(base + '/users', { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted)
          setUsers(rows.filter((row) => row.active && row.role === 'mesero'));
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [api, base]);
  return (
    <form
      className="table-control-form"
      aria-label="Asignación de mesero"
      onSubmit={(event) => {
        event.preventDefault();
        const id = String(
          new FormData(event.currentTarget).get('waiter') || '',
        );
        void c.run(async () => {
          await c.mutate('/floor-tables/' + table.id + '/control', 'PATCH', {
            expectedRevision: table.controlRevision,
            assignedWaiterId: id || null,
          });
          c.setModal(null);
          c.setToast('Asignación de mesero guardada');
        });
      }}
    >
      <label>
        Mesero asignado
        <select
          name="waiter"
          aria-label="Mesero asignado"
          defaultValue={table.assignedWaiterId || ''}
          disabled={!users || c.busy || c.offline}
        >
          <option value="">Sin asignar</option>
          {table.assignedWaiterId &&
            users &&
            !users.some((row) => row.id === table.assignedWaiterId) && (
              <option value={table.assignedWaiterId} disabled>
                {table.assignedWaiterName || 'Asignación anterior'} (no
                disponible)
              </option>
            )}
          {users?.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="error" role="alert">
          No se pudo consultar Equipo: {error}
        </p>
      )}
      {!users && !error && <p role="status">Consultando meseros activos…</p>}
      <button type="submit" disabled={!users || c.busy || c.offline}>
        Guardar asignación
      </button>
    </form>
  );
}

export function TableControlPanel({
  c,
  table,
}: {
  c: Workspace;
  table: FloorTable;
}) {
  const [availability, setAvailability] = useState(table.availability);
  const labels = {
    ready: 'Lista para servicio',
    cleaning: 'En limpieza',
    blocked: 'Bloqueada',
  };
  return (
    <section
      className="table-control-panel"
      aria-label="Disponibilidad y asignación"
    >
      <h3>Disponibilidad y asignación</h3>
      <p>
        <strong>{labels[table.availability]}</strong>
        {table.reason && ' · ' + table.reason}
      </p>
      <p>Mesero: {table.assignedWaiterName || 'Sin asignar'}</p>
      {service(c.session!.user.role) && (
        <form
          className="table-control-form"
          aria-label="Disponibilidad operativa"
          onSubmit={(event) => {
            event.preventDefault();
            const reason = String(
              new FormData(event.currentTarget).get('reason') || '',
            );
            void c.run(async () => {
              await c.mutate(
                '/floor-tables/' + table.id + '/control',
                'PATCH',
                {
                  expectedRevision: table.controlRevision,
                  availability,
                  reason,
                },
              );
              c.setModal(null);
              c.setToast('Disponibilidad de mesa actualizada');
            });
          }}
        >
          <label>
            Disponibilidad de mesa
            <select
              aria-label="Disponibilidad de mesa"
              value={availability}
              onChange={(event) =>
                setAvailability(
                  event.target.value as FloorTable['availability'],
                )
              }
              disabled={c.busy || c.offline}
            >
              <option value="ready">Lista para servicio</option>
              <option value="cleaning">En limpieza</option>
              <option value="blocked">Bloqueada</option>
            </select>
          </label>
          <label>
            Motivo de limpieza o bloqueo
            <input
              name="reason"
              defaultValue={table.reason}
              maxLength={500}
              required={availability !== 'ready'}
              disabled={c.busy || c.offline}
            />
          </label>
          <small>
            Solo se puede limpiar o bloquear una mesa libre, sin visita ni
            pedidos activos. No cierra cuentas ni cancela reservas existentes.
          </small>
          <button type="submit" disabled={c.busy || c.offline}>
            Guardar disponibilidad
          </button>
        </form>
      )}
      {manager(c.session!.user.role) && (
        <WaiterAssignment c={c} table={table} />
      )}
    </section>
  );
}
