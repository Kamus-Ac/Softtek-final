import { useActionState, useEffect, useRef } from "react";
import type { AvailabilitySelection } from "@/features/availability/types/availability";
import type { ReservationActionState, SubmitReservation } from "../types/reservation-action";
import type { ReservationContact, ReservationSchedule } from "../types/reservation";
import { ReservationScheduleDetails } from "./ReservationScheduleDetails";
import { reservationBackButton, reservationButton } from "./reservation-styles";

export function ReservationReview({ submitAction, selection, schedule, contact, onEdit, onBack }: {
  submitAction: SubmitReservation;
  selection: AvailabilitySelection;
  schedule: ReservationSchedule;
  contact: ReservationContact;
  onEdit: () => void;
  onBack: (unavailable: boolean) => void;
}) {
  const [state, action, pending] = useActionState<ReservationActionState, FormData>(submitAction, { status: "idle" });
  const submitting = useRef(false);
  useEffect(() => {
    if (!pending) submitting.current = false;
  }, [pending]);

  return (
    <div className="space-y-4">
      <ReservationScheduleDetails schedule={schedule} />
      <dl aria-label="Contacto de la solicitud" className="space-y-2 wrap-anywhere">
        <div><dt className="font-medium">Nombre</dt><dd>{contact.fullName}</dd></div>
        <div><dt className="font-medium">Correo electrónico</dt><dd>{contact.email}</dd></div>
        {contact.phone && <div><dt className="font-medium">Teléfono</dt><dd>{contact.phone}</dd></div>}
      </dl>
      <form action={action} onSubmit={(event) => {
        if (submitting.current) event.preventDefault();
        else submitting.current = true;
      }} aria-busy={pending} className="space-y-3">
        <input type="hidden" name="selection" value={JSON.stringify(selection)} />
        <input type="hidden" name="fullName" value={contact.fullName} />
        <input type="hidden" name="email" value={contact.email} />
        {contact.phone && <input type="hidden" name="phone" value={contact.phone} />}
        <input type="hidden" name="consent" value="demo" />
        <p role="status">{pending ? "Procesando la solicitud de demostración…" : ""}</p>
        {!pending && state.status === "unavailable" && <p role="alert">El horario ya no está disponible. Elige otro para continuar.</p>}
        {!pending && state.status === "invalid" && <p role="alert">La solicitud dejó de ser válida. Revisa el contacto y el horario.</p>}
        {!pending && state.status === "error" && <p role="alert">No se pudo completar la solicitud de demostración. Intenta de nuevo.</p>}
        <div className="flex flex-wrap gap-3">
          {state.status !== "unavailable" && state.status !== "invalid" && (
            <button type="submit" disabled={pending} className={reservationButton}>Solicitar reserva de demostración</button>
          )}
          <button type="button" disabled={pending} onClick={onEdit} className={reservationBackButton}>Corregir contacto</button>
          <button type="button" disabled={pending} onClick={() => onBack(state.status === "unavailable")}
            className={reservationBackButton}>Volver a elegir horario</button>
        </div>
      </form>
    </div>
  );
}
