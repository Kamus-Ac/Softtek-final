"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AvailabilitySlotPicker } from "@/features/availability/components/AvailabilitySlotPicker";
import type { AvailabilityOptions } from "@/features/availability/types/availability";
import { selectAvailabilitySlot } from "@/features/availability/utils/availability-selection";
import type { SubmitReservation } from "../types/reservation-action";
import type { ReservationContact } from "../types/reservation";
import { ReservationContactForm, type ReservationContactDraft } from "./ReservationContactForm";
import { ReservationReview } from "./ReservationReview";
import { ReservationScheduleDetails } from "./ReservationScheduleDetails";

const steps = [{ key: "slot", label: "Horario" }, { key: "contact", label: "Contacto" },
  { key: "review", label: "Revisión" }] as const;
type Step = (typeof steps)[number]["key"];

export function ReservationJourney({ options, restaurantName, submitAction, prefill }: {
  options: AvailabilityOptions;
  restaurantName: string;
  submitAction: SubmitReservation;
  prefill?: ReservationContact;
}) {
  const router = useRouter();
  const [stage, setStage] = useState<Step>("slot");
  const [choice, setChoice] = useState<{ key: string; startsAt: string }>();
  const [rejectedKey, setRejectedKey] = useState<string>();
  const [draft, setDraft] = useState<ReservationContactDraft>();
  const [contact, setContact] = useState<ReservationContact>();
  const visibleOptions = rejectedKey ? { ...options, slots: options.slots.filter(({ key }) => key !== rejectedKey) } : options;
  const selected = visibleOptions.slots.find(({ key, startsAt }) => key === choice?.key && startsAt === choice.startsAt);
  const selection = selected && selectAvailabilitySlot(visibleOptions, selected.key);
  const current = selection ? stage : "slot";
  const focusTarget = useRef<HTMLDivElement>(null);
  const previousStep = useRef<Step>("slot");
  useEffect(() => {
    if (previousStep.current !== current) focusTarget.current?.focus();
    previousStep.current = current;
  }, [current]);

  function returnToSlots(unavailable: boolean) {
    setStage("slot");
    if (unavailable) {
      setRejectedKey(selected?.key);
      setChoice(undefined);
      router.refresh();
    }
  }

  if (options.slots.length === 0) return null;
  const schedule = selected && selection ? {
    restaurantName, date: selection.date, localDate: selected.localDate, partySize: selection.partySize,
    timeZone: selection.timeZone, startsAt: selected.startsAt, label: selected.label,
  } : null;
  return (
    <div className="space-y-4">
      <ol aria-label="Pasos de la reserva" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-700">
        {steps.map(({ key, label }, index) => (
          <li key={key} aria-current={current === key ? "step" : undefined}
            className={current === key ? "font-semibold text-emerald-900" : undefined}>{index + 1}. {label}</li>
        ))}
      </ol>
      <div ref={focusTarget} tabIndex={-1} className="space-y-4">
        <div hidden={current !== "slot"}>
          {visibleOptions.slots.length > 0 ? (
            <AvailabilitySlotPicker options={visibleOptions} restaurantName={restaurantName}
              key={JSON.stringify(visibleOptions.slots.map(({ key, startsAt }) => [key, startsAt]))}
              onContinue={(key) => {
                const option = visibleOptions.slots.find((item) => item.key === key);
                if (option) {
                  setChoice({ key, startsAt: option.startsAt });
                  setStage("contact");
                }
              }} />
          ) : <p role="status">Vuelve a consultar la disponibilidad para elegir otro horario.</p>}
        </div>
        {current === "contact" && schedule && (
          <section className="space-y-4">
            <h3 className="text-lg font-semibold">Datos de contacto</h3>
            <ReservationScheduleDetails schedule={schedule} />
            {prefill && <p>Partimos del contacto de tu perfil. Puedes editarlo para esta solicitud de invitado.</p>}
            <ReservationContactForm initial={draft ?? (prefill && { ...prefill, consent: false })} onReview={(updated) => {
              setContact(updated);
              setDraft({ ...updated, consent: true });
              setStage("review");
            }} onBack={(input) => {
              setDraft(input);
              returnToSlots(false);
            }} />
          </section>
        )}
        {current === "review" && schedule && selection && contact && (
          <section className="space-y-4">
            <h3 className="text-lg font-semibold">Revisa tu solicitud de demostración</h3>
            <ReservationReview submitAction={submitAction} contact={contact} selection={selection} schedule={schedule}
              onEdit={() => setStage("contact")} onBack={returnToSlots} />
          </section>
        )}
      </div>
    </div>
  );
}
