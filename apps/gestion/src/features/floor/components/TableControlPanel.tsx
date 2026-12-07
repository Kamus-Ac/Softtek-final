'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { User } from '@/types/domain';
import type { FloorTable } from '../types';
import { service } from '@/config/navigation';
import { errorMessage } from '@/lib/format';

export function WaiterAssignment({
  c,
  table,
  disabled = false,
}: {
  c: Workspace;
  table: FloorTable;
  disabled?: boolean;
}) {
  const [users, setUsers] = useState<User[]>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<{
    value: string;
    revision: number;
  } | null>(null);
  const { api, base } = c;
  useEffect(() => {
    const controller = new AbortController();
    void api
      .request<User[]>(base + '/users', { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted)
          setUsers(rows.filter((row) => row.active && row.role === 'mesero'));
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      });
    return () => controller.abort();
  }, [api, base]);
  const value = draft?.value ?? table.assignedWaiterId ?? '';
  const unavailable = value && users && !users.some((row) => row.id === value);
  return (
    <section className="table-detail-card" aria-label="Responsable de la mesa">
      <h3>Responsable</h3>
      <p>Asigna quién dará seguimiento a esta mesa.</p>
      <form
        className="table-control-form"
        aria-label="Asignación de mesero"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft) return;
          void c.run(async () => {
            setError('');
            setNotice('');
            try {
              await c.mutate(
                '/floor-tables/' + table.id + '/control',
                'PATCH',
                {
                  expectedRevision: draft.revision,
                  assignedWaiterId: value || null,
                },
              );
              setDraft(null);
              setNotice('Responsable actualizado');
              c.setToast('Asignación de mesero guardada');
            } catch (err) {
              setError(errorMessage(err));
              c.refresh();
            }
          });
        }}
      >
        <label>
          Mesero asignado
          <select
            name="waiter"
            aria-label="Mesero asignado"
            value={value}
            onChange={(event) => {
              setDraft({
                value: event.target.value,
                revision: draft?.revision ?? table.controlRevision,
              });
              setNotice('');
            }}
            disabled={!users || disabled || c.busy || c.offline}
          >
            <option value="">Sin asignar</option>
            {unavailable && (
              <option value={value} disabled>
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
        {!users && !error && <p role="status">Consultando meseros activos…</p>}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {draft && draft.revision !== table.controlRevision && (
          <p role="alert">
            La mesa cambió. Descarta el borrador y revisa la asignación actual.
          </p>
        )}
        <div className="actions">
          <button
            disabled={
              !users ||
              !draft ||
              disabled ||
              c.busy ||
              c.offline ||
              draft.revision !== table.controlRevision
            }
          >
            Guardar asignación
          </button>
          {draft && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setDraft(null);
                setError('');
              }}
            >
              Descartar asignación
            </button>
          )}
        </div>
        {notice && (
          <p role="status" className="table-saved">
            {notice}
          </p>
        )}
      </form>
    </section>
  );
}

export function TableControlPanel({
  c,
  table,
  disabled = false,
}: {
  c: Workspace;
  table: FloorTable;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<{
    availability: FloorTable['availability'];
    reason: string;
    revision: number;
  } | null>(null);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const availability = draft?.availability ?? table.availability;
  const reason = draft?.reason ?? table.reason;
  const update = (patch: Partial<NonNullable<typeof draft>>) => {
    setDraft({
      ...{
        availability: table.availability,
        reason: table.reason,
        revision: table.controlRevision,
      },
      ...draft,
      ...patch,
    });
    setNotice('');
  };
  const labels = {
    ready: 'Lista para servicio',
    cleaning: 'En limpieza',
    blocked: 'Bloqueada',
  };
  const occupied =
    table.status !== 'free' || !!table.activeVisit || table.activeOrders > 0;
  return (
    <section
      className="table-detail-card table-control-panel"
      aria-label="Disponibilidad y asignación"
    >
      <span className="floor-eyebrow">PREPARACIÓN DEL SALÓN</span>
      <h3>Disponibilidad de la mesa</h3>
      <p>
        Estado actual: <strong>{labels[table.availability]}</strong>
        {table.reason && ' · ' + table.reason}
      </p>
      {service(c.session!.user.role) && (
        <form
          className="table-control-form"
          aria-label="Disponibilidad operativa"
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft) return;
            void c.run(async () => {
              setError('');
              setNotice('');
              try {
                await c.mutate(
                  '/floor-tables/' + table.id + '/control',
                  'PATCH',
                  { expectedRevision: draft.revision, availability, reason },
                );
                setDraft(null);
                setNotice('Disponibilidad actualizada');
                c.setToast('Disponibilidad de mesa actualizada');
              } catch (err) {
                setError(errorMessage(err));
                c.refresh();
              }
            });
          }}
        >
          <label>
            Disponibilidad de mesa
            <select
              aria-label="Disponibilidad de mesa"
              value={availability}
              onChange={(event) =>
                update({
                  availability: event.target
                    .value as FloorTable['availability'],
                })
              }
              disabled={disabled || c.busy || c.offline}
            >
              <option value="ready">Lista para servicio</option>
              <option value="cleaning" disabled={occupied}>
                En limpieza
              </option>
              <option value="blocked" disabled={occupied}>
                Bloqueada
              </option>
            </select>
          </label>
          {availability !== 'ready' && (
            <label>
              Motivo de limpieza o bloqueo
              <input
                name="reason"
                value={reason}
                onChange={(event) => update({ reason: event.target.value })}
                maxLength={500}
                required
                disabled={disabled || c.busy || c.offline}
              />
            </label>
          )}
          <small>
            {occupied
              ? 'Hay una visita o pedidos activos. Finaliza el servicio antes de limpiar o bloquear.'
              : 'Limpieza y bloqueo impiden nuevas ocupaciones. No cancelan reservas existentes.'}
          </small>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {draft && draft.revision !== table.controlRevision && (
            <p role="alert">
              La mesa cambió. Descarta los cambios para usar los datos actuales.
            </p>
          )}
          <div className="actions">
            <button
              disabled={
                !draft ||
                disabled ||
                c.busy ||
                c.offline ||
                draft.revision !== table.controlRevision
              }
            >
              Guardar disponibilidad
            </button>
            {draft && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setDraft(null);
                  setError('');
                }}
              >
                Descartar disponibilidad
              </button>
            )}
          </div>
          {notice && (
            <p className="table-saved" role="status">
              {notice}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
