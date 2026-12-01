'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCustomerApi } from '@/features/auth/components/CustomerSession';
import type { Reservation } from '@/types/domain';
import { when, errorMessage } from '@/lib/format';

export function ConfirmationScreen({
  id,
  token,
}: {
  id: string;
  token: string;
}) {
  const api = useCustomerApi();
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .request<Reservation>(
        '/public/reservations/' +
          encodeURIComponent(id) +
          '?token=' +
          encodeURIComponent(token),
      )
      .then((result) => {
        if (active) setReservation(result);
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [api, id, token]);
  async function cancel() {
    setBusy(true);
    setError('');
    try {
      await api.post(
        '/public/reservations/' + encodeURIComponent(id) + '/cancel',
        { token },
      );
      setReservation(
        await api.request<Reservation>(
          '/public/reservations/' +
            encodeURIComponent(id) +
            '?token=' +
            encodeURIComponent(token),
        ),
      );
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  if (!reservation)
    return (
      <section className="card">
        <h1>
          {error
            ? 'No se pudo consultar la reserva'
            : 'Consultando tu reserva…'}
        </h1>
        <p role="alert">{error}</p>
        <Link href="/">Volver al directorio</Link>
      </section>
    );
  const r = reservation;
  return (
    <section className="card confirmation">
      <span className="eyebrow">TU RESERVA</span>
      <h1>
        {r.status === 'confirmed'
          ? 'Reserva confirmada'
          : r.status === 'cancelled'
            ? 'Reserva cancelada'
            : r.status === 'arrived'
              ? 'Llegada registrada'
              : 'Visita completada'}
      </h1>
      <h2>{r.restaurant.name}</h2>
      <p>
        {r.name} · {r.guests} personas
      </p>
      <p>
        {when(r.startsAt)} · {r.tableLabel}
      </p>
      <p>Código: {r.id}</p>
      <p>
        Guarda esta dirección para consultar o cancelar tu reserva. El gerente
        ya puede verla en su sistema.
      </p>
      <p className="notice">
        Confirmación de correo en modo demo, sin envío externo.
      </p>
      {r.status === 'confirmed' && (
        <button disabled={busy} onClick={() => void cancel()}>
          Cancelar mi reserva
        </button>
      )}
      <p role="alert">{error}</p>
      <p>
        <Link href={'/' + r.restaurant.slug}>Volver al restaurante</Link>
      </p>
    </section>
  );
}
