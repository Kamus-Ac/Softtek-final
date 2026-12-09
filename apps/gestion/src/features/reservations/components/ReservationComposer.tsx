'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { Field } from '@/components/ui/Controls';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Reservation } from '@/types/domain';
import { ApiError } from '@/lib/api-client';
import { localDate, errorMessage } from '@/lib/format';
import { reservationDay, reservationTime } from '../agenda';

type Candidate = { id: string; label: string; seats: number };
type Criteria = { date: string; time: string; guests: string };
const key = (slot: Criteria) => new URLSearchParams(slot).toString();
export function ReservationComposer({
  c,
  reservation,
  initialDate,
}: {
  c: Workspace;
  reservation?: Reservation;
  initialDate?: string;
}) {
  const [slot, setSlot] = useState<Criteria>({
    date: reservation
      ? reservationDay(reservation.startsAt)
      : initialDate || localDate(),
    time: reservation ? reservationTime(reservation.startsAt) : '14:00',
    guests: String(reservation?.guests ?? 2),
  });
  const [tables, setTables] = useState<Candidate[] | null>(null),
    [checked, setChecked] = useState(''),
    [tableId, setTableId] = useState(''),
    [name, setName] = useState(reservation?.name || ''),
    [email, setEmail] = useState(reservation?.email || ''),
    [consent, setConsent] = useState(false),
    [querying, setQuerying] = useState(false),
    [saving, setSaving] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [error, setError] = useState('');
  const id = useId(),
    alive = useRef(true),
    sequence = useRef(0),
    pending = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    const invalidate = () => {
      sequence.current++;
      pending.current?.abort();
      setChecked('');
      setQuerying(false);
    };
    window.addEventListener('offline', invalidate);
    return () => {
      alive.current = false;
      pending.current?.abort();
      window.removeEventListener('offline', invalidate);
    };
  }, []);
  const close = () => {
    if (!saving) {
      c.setModal(null);
      if (uncertain || reservation) c.refresh();
    }
  };
  const update = (patch: Partial<Criteria>) => {
    sequence.current++;
    pending.current?.abort();
    setQuerying(false);
    setSlot((current) => ({ ...current, ...patch }));
    setTables(null);
    setChecked('');
    setTableId('');
    setError('');
  };
  const query = async (form: HTMLFormElement) => {
    const inputs = ['date', 'time', 'guests'].map(
      (field) => form.elements.namedItem(field) as HTMLInputElement,
    );
    if (!inputs.every((input) => input.reportValidity())) return;
    const current = ++sequence.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setQuerying(true);
    setError('');
    setChecked('');
    try {
      const result = await c.api.request<Candidate[]>(
        c.base +
          '/reservation-availability?' +
          key(slot) +
          (reservation
            ? '&reservationId=' + encodeURIComponent(reservation.id)
            : ''),
        {
          cache: 'no-store',
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        },
      );
      if (!alive.current || sequence.current !== current) return;
      setTables(result);
      setChecked(key(slot));
      setTableId((previous) =>
        result.some((row) => row.id === previous) ? previous : '',
      );
    } catch (err) {
      if (alive.current && sequence.current === current)
        setError(errorMessage(err));
    } finally {
      if (alive.current && sequence.current === current) setQuerying(false);
    }
  };
  const ready =
    (!reservation || !!reservation.version) &&
    checked === key(slot) &&
    !!tableId &&
    !!tables?.some((row) => row.id === tableId);
  return (
    <Modal
      title={reservation ? 'Cambiar reserva' : 'Nueva reserva'}
      close={close}
      className="reservation-dialog"
    >
      {reservation && (
        <p>
          Para {reservation.name} · {reservation.email}. Se conserva la
          referencia de confirmación.
        </p>
      )}
      {reservation && !reservation.version && (
        <p role="alert">Actualiza la agenda antes de cambiar esta reserva.</p>
      )}
      <p>
        Horario actual: {c.restaurant!.openingTime}–{c.restaurant!.closingTime}{' '}
        · CDMX. Cada reserva ocupa 90 minutos y debe quedar dentro del horario.
      </p>
      {error && !uncertain && (
        <Notice
          tone="error"
          title={
            reservation
              ? 'No se pudo completar el cambio de horario'
              : 'Revisa los datos de la reserva'
          }
        >
          {error}
        </Notice>
      )}
      {uncertain && (
        <Notice tone="error" title="No se confirmó el resultado del envío.">
          Cierra y revisa la agenda antes de registrar otra reserva.
        </Notice>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready || saving || uncertain || c.offline) return;
          setSaving(true);
          setError('');
          void c.api
            .request<Reservation>(
              c.base +
                '/reservations' +
                (reservation ? '/' + reservation.id + '/schedule' : ''),
              {
                method: reservation ? 'PUT' : 'POST',
                signal: AbortSignal.timeout(10000),
                body: JSON.stringify({
                  ...slot,
                  guests: Number(slot.guests),
                  tableId,
                  ...(reservation
                    ? { expectedVersion: reservation.version }
                    : { name, email, consent }),
                }),
              },
            )
            .then((created) => {
              if (!alive.current) return;
              c.setModal(null);
              c.refresh();
              c.navigate('reservations', created.id);
              c.setToast(
                (reservation
                  ? 'Reserva actualizada · '
                  : 'Reserva registrada · ') + created.id.slice(0, 8),
              );
            })
            .catch((err) => {
              if (!alive.current) return;
              setError(errorMessage(err));
              setChecked('');
              if (!(err instanceof ApiError) || err.status >= 500)
                setUncertain(true);
            })
            .finally(() => {
              if (alive.current) setSaving(false);
            });
        }}
      >
        <fieldset disabled={saving || uncertain || c.offline}>
          <legend>Horario y capacidad</legend>
          <div className="reservation-filters">
            <Field
              label="Fecha"
              name="date"
              type="date"
              value={slot.date}
              onChange={(event) => update({ date: event.target.value })}
              required
            />
            <Field
              label="Hora"
              name="time"
              type="time"
              value={slot.time}
              onChange={(event) => update({ time: event.target.value })}
              required
            />
            <Field
              label="Personas"
              name="guests"
              type="number"
              min="1"
              max="30"
              step="1"
              value={slot.guests}
              onChange={(event) => update({ guests: event.target.value })}
              required
            />
          </div>
          <button
            type="button"
            disabled={querying}
            onClick={(event) => void query(event.currentTarget.form!)}
          >
            {querying ? 'Consultando mesas…' : 'Consultar mesas'}
          </button>
          <div className="reservation-filter">
            <label htmlFor={id + '-table'}>Mesa disponible</label>
            <select
              id={id + '-table'}
              name="tableId"
              value={tableId}
              onChange={(event) => setTableId(event.target.value)}
              required
            >
              <option value="">Selecciona una mesa consultada</option>
              {(tables || []).map((table) => (
                <option key={table.id} value={table.id}>
                  {table.label} · capacidad {table.seats}
                </option>
              ))}
            </select>
          </div>
          {querying ? (
            <LoadingState
              title="Consultando mesas disponibles"
              description="Estamos revisando la capacidad y las reservas de ese horario."
              shape="list"
            />
          ) : (
            <p role="status">
              {tables === null
                ? 'Consulta disponibilidad para elegir mesa.'
                : !checked
                  ? 'Disponibilidad anterior: vuelve a consultar.'
                  : tables.length
                    ? tables.length +
                      ' mesas disponibles en esta consulta. Se comprobarán otra vez al guardar.'
                    : 'No hay mesas disponibles para ese horario y cantidad.'}
            </p>
          )}
          {!reservation && (
            <>
              <Field
                label="Nombre del cliente"
                name="name"
                value={name}
                maxLength={200}
                onChange={(event) => setName(event.target.value)}
                required
              />
              <Field
                label="Correo de confirmación"
                name="email"
                type="email"
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              <label className="reservation-consent">
                <input
                  name="consent"
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  required
                />{' '}
                El cliente acepta usar sus datos para gestionar esta reserva.
              </label>
            </>
          )}
          <small>
            La confirmación se guarda en la bandeja de correos. No se envía
            correo real.
          </small>
        </fieldset>
        {c.offline && (
          <p role="note">
            Sin conexión: conserva el formulario abierto para consultar de nuevo
            al reconectar.
          </p>
        )}
        <div className="actions">
          <button
            className="action-success"
            disabled={!ready || saving || querying || uncertain || c.offline}
          >
            {saving
              ? 'Guardando reserva…'
              : reservation
                ? 'Guardar cambios de reserva'
                : 'Confirmar reserva'}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={saving}
            onClick={close}
          >
            Cerrar reserva
          </button>
        </div>
      </form>
    </Modal>
  );
}
