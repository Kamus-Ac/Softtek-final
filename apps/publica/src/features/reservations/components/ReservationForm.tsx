'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { Field } from '@/components/ui/Field';
import {
  useCustomer,
  useCustomerApi,
} from '@/features/auth/components/CustomerSession';
import { today, errorMessage, privateReservationPath } from '@/lib/format';
import type { AvailableTable, ReservationCreated } from '@/types/domain';

export function ReservationForm({ slug }: { slug: string }) {
  const { session } = useCustomer();
  const api = useCustomerApi();
  const router = useRouter();
  const [tables, setTables] = useState<AvailableTable[]>([]);
  const [checkedQuery, setCheckedQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const query = (form: HTMLFormElement) => {
    const values = new FormData(form);
    return new URLSearchParams({
      date: String(values.get('date')),
      time: String(values.get('time')),
      guests: String(values.get('guests')),
    }).toString();
  };
  async function availability(form: HTMLFormElement) {
    setBusy(true);
    setError('');
    try {
      const criteria = query(form);
      const result = await api.request<AvailableTable[]>(
        '/public/restaurants/' +
          encodeURIComponent(slug) +
          '/availability?' +
          criteria,
      );
      // Only enable submission if the inputs still match the completed request.
      if (query(form) !== criteria) return;
      setTables(result);
      setCheckedQuery(criteria);
      setMessage(
        result.length
          ? 'Elige una mesa y confirma tus datos.'
          : 'Prueba otra hora, fecha o cantidad de personas.',
      );
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    try {
      if (query(form) !== checkedQuery || !input.tableId)
        throw new Error('Consulta disponibilidad para ese horario.');
      const result = await api.post<ReservationCreated>(
        '/public/restaurants/' + encodeURIComponent(slug) + '/reservations',
        {
          ...input,
          guests: Number(input.guests),
          consent: input.consent === 'on',
        },
      );
      router.push(privateReservationPath(result.confirmationUrl));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card" id="reservar">
      <h2>Reserva tu mesa</h2>
      <p>Duración estimada: 90 minutos.</p>
      <form
        data-form="reserve"
        onSubmit={submit}
        onChange={(event) => {
          if (
            ['date', 'time', 'guests'].includes(
              event.target instanceof HTMLInputElement ||
                event.target instanceof HTMLSelectElement
                ? event.target.name
                : '',
            )
          ) {
            setTables([]);
            setCheckedQuery('');
          }
        }}
      >
        <Field
          label="Fecha"
          name="date"
          type="date"
          defaultValue={today()}
          min={today()}
          required
        />
        <Field
          label="Hora"
          name="time"
          type="time"
          defaultValue="14:00"
          step="1800"
          required
        />
        <Field
          label="Personas"
          name="guests"
          type="number"
          defaultValue="2"
          min="1"
          max="30"
          required
        />
        <button
          type="button"
          disabled={busy}
          onClick={(event) => void availability(event.currentTarget.form!)}
        >
          Consultar disponibilidad
        </button>
        <label>
          Mesa disponible
          <select name="tableId" required key={checkedQuery}>
            {tables.length ? (
              tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} · {t.seats} personas
                </option>
              ))
            ) : (
              <option value="">Primero consulta disponibilidad</option>
            )}
          </select>
        </label>
        <Field
          label="Tu nombre"
          name="name"
          key={'name-' + session?.user.id}
          defaultValue={session?.user.name || ''}
          required
        />
        <Field
          label="Correo de confirmación"
          name="email"
          key={'email-' + session?.user.id}
          type="email"
          defaultValue={session?.user.email || ''}
          required
        />
        <label className="consent">
          <input name="consent" type="checkbox" required /> Acepto que se use mi
          nombre y correo para gestionar esta reserva.
        </label>
        <small>
          En esta beta el correo se guarda en una bandeja demo; la confirmación
          y cancelación funcionan aquí.
        </small>
        <button id="confirm-reservation" disabled={busy || !tables.length}>
          Confirmar reserva
        </button>
        <p className="message" role="status">
          {message}
        </p>
        <p className="form-error" role="alert">
          {error}
        </p>
      </form>
    </section>
  );
}
