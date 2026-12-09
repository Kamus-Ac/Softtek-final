'use client';
import { useId, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { FloorTable } from '../types';
import { manager, service, labels } from '@/config/navigation';
import { errorMessage } from '@/lib/format';
import { elapsed } from '../elapsed';
import { WaiterAssignment } from './TableControlPanel';
import { MealProgressControls } from './MealProgressControls';
import { PlaceServiceControls } from './PlaceServiceControls';

function GuestEditor({
  c,
  table,
  disabled,
}: {
  c: Workspace;
  table: FloorTable;
  disabled: boolean;
}) {
  const visit = table.activeVisit!;
  const inputId = useId();
  const [draft, setDraft] = useState<{
    value: string;
    at: string | null;
  } | null>(null);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const value = draft?.value ?? String(visit.guestCount ?? '');
  const changed = !!draft && draft.at !== visit.guestUpdatedAt;
  const update = (value: string) => {
    setDraft({ value, at: draft ? draft.at : visit.guestUpdatedAt });
    setNotice('');
  };
  return (
    <section className="table-detail-card table-guests">
      <span className="floor-eyebrow">EN ESTA VISITA</span>
      <h3>Comensales</h3>
      <p>Registra cuántas personas están en la mesa.</p>
      <form
        className="guest-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft || changed) return;
          void c.run(async () => {
            setError('');
            setNotice('');
            try {
              await c.mutate('/floor-visits/' + visit.id, 'PATCH', {
                guestCount: value === '' ? null : Number(value),
              });
              setDraft(null);
              setNotice('Comensales guardados');
              c.setToast('Conteo declarado guardado');
            } catch (err) {
              setError(errorMessage(err));
              c.refresh();
            }
          });
        }}
      >
        <label htmlFor={inputId}>Comensales presentes</label>
        <span className="table-guest-stepper">
          <button
            type="button"
            aria-label="Disminuir comensales"
            disabled={
              disabled ||
              c.busy ||
              c.offline ||
              value === '' ||
              Number(value) <= 0
            }
            onClick={() => update(String(Number(value) - 1))}
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <input
            id={inputId}
            name="guestCount"
            type="number"
            inputMode="numeric"
            min="0"
            max={table.seats}
            step="1"
            placeholder="Sin conteo"
            value={value}
            onChange={(event) => update(event.target.value)}
            disabled={disabled || c.busy || c.offline}
          />
          <button
            type="button"
            aria-label="Aumentar comensales"
            disabled={
              disabled || c.busy || c.offline || Number(value) >= table.seats
            }
            onClick={() => update(String(Number(value || 0) + 1))}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </span>
        <small>
          Capacidad: {table.seats}. Vacío es desconocido; cero es un conteo
          declarado.
        </small>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {changed && (
          <p role="alert">
            El conteo cambió en otra sesión. Descarta el borrador para revisar
            el dato actual.
          </p>
        )}
        <div className="actions">
          <button
            disabled={!draft || changed || disabled || c.busy || c.offline}
          >
            Guardar comensales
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
              Descartar conteo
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
export function TableVisitPanel({
  c,
  table,
  now,
  disabled = false,
}: {
  c: Workspace;
  table: FloorTable;
  now: number;
  disabled?: boolean;
}) {
  const visit = table.activeVisit;
  return (
    <section
      className="table-visit-panel"
      aria-label="Visita y tiempos de mesa"
    >
      <dl className="visit-stats">
        <div>
          <dt>Tiempo en mesa</dt>
          <dd>
            {table.status === 'free'
              ? 'Sin visita activa'
              : elapsed(visit?.openedAt || table.occupiedAt, now)}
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
                  visit?.firstServiceAt ? table.lastServiceAt : visit?.openedAt,
                  now,
                )}
          </dd>
        </div>
        <div>
          <dt>Comensales declarados</dt>
          <dd>{visit?.guestCount ?? 'Desconocido'}</dd>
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
      <div className="table-service-grid">
        {visit && service(c.session!.user.role) ? (
          <GuestEditor key={visit.id} c={c} table={table} disabled={disabled} />
        ) : (
          <section className="table-detail-card">
            <h3>{visit ? 'Visita en curso' : 'Recibe a tus comensales'}</h3>
            <p>
              {visit
                ? 'Puedes consultar los datos de esta visita.'
                : 'Ocupa la mesa o toma un pedido para iniciar una visita y registrar comensales.'}
            </p>
          </section>
        )}
        {manager(c.session!.user.role) ? (
          <WaiterAssignment c={c} table={table} disabled={disabled} />
        ) : (
          <section className="table-detail-card">
            <h3>Responsable</h3>
            <p>{table.assignedWaiterName || 'Sin asignar'}</p>
          </section>
        )}
        {visit && (
          <section className="table-detail-card table-observations">
            <h3>Servicio y platos</h3>
            <p>Confirma lo que observas mientras atiendes la mesa.</p>
            <MealProgressControls c={c} table={table} disabled={disabled} />
            <PlaceServiceControls c={c} table={table} disabled={disabled} />
          </section>
        )}
        <section className="table-detail-card table-current-orders">
          <h3>Pedidos de esta mesa</h3>
          {table.serviceOrders?.length ? (
            <ul>
              {table.serviceOrders.map((order) => (
                <li key={order.id}>
                  <span>{order.item}</span>
                  <strong>{labels[order.status] || order.status}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p>Sin pedidos activos registrados.</p>
          )}
        </section>
      </div>
    </section>
  );
}
