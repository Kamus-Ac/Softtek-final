"use client";

import { useId, useState } from "react";
import type { AvailabilityOptions } from "../types/availability";
import { formatCalendarDate } from "../utils/availability-date";
import { selectAvailabilitySlot } from "../utils/availability-selection";

export function AvailabilitySlotPicker({ options, restaurantName, onContinue }: {
  options: AvailabilityOptions;
  restaurantName: string;
  onContinue: (key: string) => void;
}) {
  const group = useId();
  const [selectedKey, setSelectedKey] = useState("");
  const selected = options.slots.find(({ key }) => key === selectedKey);
  const selection = selected ? selectAvailabilitySlot(options, selected.key) : null;

  return (
    <div className="space-y-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 font-medium">Elige un horario</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {options.slots.map(({ key, label, startsAt }) => (
            <label key={key}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-stone-400 px-3 py-2 has-checked:border-emerald-800 has-checked:bg-emerald-50">
              <input type="radio" name={group} value={key} checked={key === selectedKey}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (selectAvailabilitySlot(options, value)) setSelectedKey(value);
                }}
                className="size-5 shrink-0 accent-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800" />
              <time dateTime={startsAt}>{label}</time>
            </label>
          ))}
        </div>
      </fieldset>
      <noscript><p>Activa JavaScript para ver el resumen de selección.</p></noscript>
      <div aria-live="polite">
        {selection && selected && (
          <section className="space-y-2 rounded-lg border border-stone-300 bg-stone-50 p-4">
            <h3 className="text-lg font-semibold">Selección preliminar</h3>
            <dl className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
              <div><dt className="font-medium">Restaurante</dt><dd>{restaurantName}</dd></div>
              <div><dt className="font-medium">Fecha de consulta</dt><dd>{formatCalendarDate(selection.date)}</dd></div>
              {selected.localDate !== selection.date && (
                <div><dt className="font-medium">Fecha del horario</dt><dd>{formatCalendarDate(selected.localDate)}</dd></div>
              )}
              <div><dt className="font-medium">Personas</dt><dd>{selection.partySize}</dd></div>
              <div><dt className="font-medium">Horario</dt><dd><time dateTime={selection.slot.startsAt}>{selected.label}</time></dd></div>
              <div><dt className="font-medium">Zona horaria</dt><dd className="wrap-anywhere">{selection.timeZone}</dd></div>
            </dl>
            <p>La disponibilidad es simulada y deberá confirmarse antes de completar una reserva.</p>
          </section>
        )}
      </div>
      {selection && selected && (
        <button type="button" onClick={() => onContinue(selected.key)}
          className="min-h-11 rounded-md bg-emerald-900 px-4 py-2 font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">
          Continuar con el contacto
        </button>
      )}
    </div>
  );
}
