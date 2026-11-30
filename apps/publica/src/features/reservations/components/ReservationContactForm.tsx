import { useState, type FormEvent } from "react";
import { contactLimits, validateReservationContact, type ContactErrors } from "../utils/reservation-validation";
import type { ReservationContact } from "../types/reservation";
import { reservationBackButton, reservationButton } from "./reservation-styles";

const inputStyle = "min-h-11 w-full rounded-md border border-stone-500 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const fields = [
  { name: "fullName", label: "Nombre completo", type: "text", required: true },
  { name: "email", label: "Correo electrónico", type: "email", required: true },
  { name: "phone", label: "Teléfono (opcional)", type: "tel", required: false },
] as const;

export type ReservationContactDraft = ReservationContact & { consent: boolean };

function getDraft(form: HTMLFormElement): ReservationContactDraft {
  const values = new FormData(form);
  return { fullName: String(values.get("fullName") ?? ""), email: String(values.get("email") ?? ""),
    phone: String(values.get("phone") ?? ""), consent: values.get("consent") === "demo" };
}

export function ReservationContactForm({ initial, onReview, onBack }: {
  initial?: ReservationContactDraft;
  onReview: (contact: ReservationContact) => void;
  onBack: (draft: ReservationContactDraft) => void;
}) {
  const [errors, setErrors] = useState<ContactErrors & { consent?: string }>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const draft = getDraft(form);
    const result = validateReservationContact(draft);
    const { consent } = draft;
    if (result.contact && consent) {
      onReview(result.contact);
      return;
    }
    const issues = { ...result.errors, ...(!consent && { consent: "Confirma el uso de los datos en la demostración." }) };
    setErrors(issues);
    const first = fields.find(({ name }) => issues[name])?.name ?? "consent";
    const input = form.elements.namedItem(first);
    if (input instanceof HTMLInputElement) input.focus();
  }

  return (
    <form method="post" noValidate autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
      <p>Usa datos ficticios. Se procesan para esta solicitud de demostración y el comprobante lleva sólo los datos del horario.</p>
      {fields.map(({ name, label, type, required }) => (
        <div className="space-y-1" key={name}>
          <label className="block font-medium" htmlFor={`contact-${name}`}>{label}</label>
          <input type={type} id={`contact-${name}`} name={name} required={required} maxLength={contactLimits[name]}
            defaultValue={initial?.[name] ?? ""} className={inputStyle}
            aria-invalid={!!errors[name]} aria-describedby={errors[name] ? `contact-${name}-error` : undefined} />
          {errors[name] && <p role="alert" id={`contact-${name}-error`} className="text-sm text-red-800">{errors[name]}</p>}
        </div>
      ))}
      <div>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="consent" value="demo" required defaultChecked={initial?.consent ?? false}
            aria-invalid={!!errors.consent} aria-describedby={errors.consent ? "contact-consent-error" : undefined}
            className="size-5 shrink-0 accent-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2" />
          <span>Acepto que se usen estos datos ficticios para la demostración.</span>
        </label>
        {errors.consent && <p role="alert" id="contact-consent-error" className="text-sm text-red-800">{errors.consent}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={reservationButton}>Revisar solicitud</button>
        <button type="button" onClick={(event) => {
          if (event.currentTarget.form) onBack(getDraft(event.currentTarget.form));
        }} className={reservationBackButton}>Volver al horario</button>
      </div>
    </form>
  );
}
