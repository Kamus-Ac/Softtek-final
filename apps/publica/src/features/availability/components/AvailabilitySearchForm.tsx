import Form from "next/form";
import type { AvailabilitySearch } from "../utils/availability-params";

const fieldStyle = "min-h-11 w-full min-w-0 rounded-md border border-stone-500 bg-white px-3 text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

export function AvailabilitySearchForm({ action, today, search }: {
  action: string;
  today: string;
  search: AvailabilitySearch;
}) {
  const { fields, errors } = search;
  return (
    <Form action={action} prefetch={false} aria-label="Consultar horarios reservables"
      className="grid gap-4 rounded-xl border border-stone-300 bg-stone-50 p-4 sm:grid-cols-2">
      <div className="min-w-0 space-y-1">
        <label htmlFor="availability-date" className="block font-medium">Fecha</label>
        <input id="availability-date" name="date" type="date" min={today} max="9999-12-31"
          defaultValue={fields.date} required className={fieldStyle} aria-invalid={errors.date ? true : undefined}
          aria-describedby={errors.date ? "availability-date-error" : undefined} />
        {errors.date && <p id="availability-date-error" className="text-sm text-red-800">{errors.date}</p>}
      </div>
      <div className="min-w-0 space-y-1">
        <label htmlFor="availability-people" className="block font-medium">Número de personas</label>
        <input id="availability-people" name="partySize" type="number" inputMode="numeric"
          min={1} max={Number.MAX_SAFE_INTEGER} step={1} defaultValue={fields.partySize} required className={fieldStyle}
          aria-invalid={errors.partySize ? true : undefined} aria-describedby={errors.partySize ? "availability-people-error" : undefined} />
        {errors.partySize && <p id="availability-people-error" className="text-sm text-red-800">{errors.partySize}</p>}
      </div>
      <button type="submit"
        className="min-h-11 rounded-md bg-emerald-900 px-4 font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 sm:col-span-2 sm:justify-self-start">
        Consultar disponibilidad
      </button>
    </Form>
  );
}
