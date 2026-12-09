'use client';
import { useState } from 'react';
import type { Reservation } from '@/types/domain';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Modal } from '@/components/ui/Modal';
import { dateTime, errorMessage } from '@/lib/format';
import { ApiError } from '@/lib/api-client';

export function ReservationAction({
  c,
  reservation,
  action,
}: {
  c: Workspace;
  reservation: Reservation;
  action: 'arrived' | 'cancelled';
}) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [review, setReview] = useState(false);
  const arrival = action === 'arrived';
  const close = () => {
    if (!saving) {
      c.setModal(null);
      if (review) c.refresh();
    }
  };
  return (
    <Modal
      title={arrival ? 'Recibir reserva' : 'Cancelar reserva'}
      className="reservation-dialog"
      close={close}
    >
      <h3>{reservation.name}</h3>
      <p>
        {reservation.tableLabel} · {reservation.guests} personas
      </p>
      <p>{dateTime(reservation.startsAt)} · CDMX</p>
      <p>
        {arrival
          ? 'La llegada ocupa esta mesa e inicia una visita con el conteo declarado de la reserva. Confirma cuando el grupo haya llegado.'
          : 'La reserva dejará de apartar la mesa en este horario. Esta acción no cierra visitas ni cancela pedidos.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {review && (
        <p role="status">
          Revisa la agenda actualizada antes de realizar otra operación. No se
          reenvió la solicitud.
        </p>
      )}
      {!reservation.version && (
        <p role="alert">
          Actualiza la agenda para consultar el estado actual de esta reserva.
        </p>
      )}
      <div className="actions">
        <button
          className={arrival ? 'action-success' : 'action-danger'}
          disabled={saving || review || c.offline || !reservation.version}
          onClick={() => {
            setSaving(true);
            setError('');
            void c.api
              .request(c.base + '/reservations/' + reservation.id, {
                method: 'PATCH',
                signal: AbortSignal.timeout(10000),
                body: JSON.stringify({
                  status: action,
                  expectedVersion: reservation.version,
                }),
              })
              .then(() => {
                c.setModal(null);
                c.refresh();
                c.setToast(
                  arrival ? 'Llegada registrada' : 'Reserva cancelada',
                );
              })
              .catch((err) => {
                setError(errorMessage(err));
                if (
                  !(err instanceof ApiError) ||
                  err.status >= 500 ||
                  err.status === 409
                )
                  setReview(true);
              })
              .finally(() => setSaving(false));
          }}
        >
          {saving
            ? 'Guardando…'
            : arrival
              ? 'Confirmar llegada'
              : 'Confirmar cancelación'}
        </button>
        <button className="secondary" disabled={saving} onClick={close}>
          {review ? 'Volver y actualizar agenda' : 'Volver sin cambios'}
        </button>
      </div>
      {c.offline && (
        <p role="note">Sin conexión: espera a reconectar para confirmar.</p>
      )}
    </Modal>
  );
}
