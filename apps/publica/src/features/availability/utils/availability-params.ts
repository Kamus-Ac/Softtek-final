import type { AvailabilityQuery } from "../types/availability";
import { parseCalendarDate } from "./availability-date";

export type AvailabilityCriteria = Pick<AvailabilityQuery, "date" | "partySize">;
export type AvailabilitySearchParams = Record<string, string | string[] | undefined>;
export type AvailabilityFields = Record<keyof AvailabilityCriteria, string>;
type AvailabilityFieldErrors = Partial<AvailabilityFields>;

export type AvailabilitySearch = {
  fields: AvailabilityFields;
  errors: AvailabilityFieldErrors;
} & ({ status: "initial" | "invalid" } | { status: "valid"; criteria: AvailabilityCriteria });

export function readAvailabilitySearch(params: AvailabilitySearchParams, today: string): AvailabilitySearch {
  const { date, partySize } = params;
  if (date === undefined && partySize === undefined) {
    return { status: "initial", fields: { date: today, partySize: "2" }, errors: {} };
  }

  const calendarDate = typeof date === "string" && parseCalendarDate(date) ? date : "";
  const size = typeof partySize === "string" ? Number(partySize) : NaN;
  const people = Number.isSafeInteger(size) && size > 0 && String(size) === partySize ? partySize : "";
  const fields = { date: calendarDate, partySize: people };
  const errors: AvailabilityFieldErrors = {};
  if (!calendarDate) errors.date = "Indica una fecha válida en el calendario.";
  else if (calendarDate < today) errors.date = "Elige hoy o una fecha futura en la zona horaria del restaurante.";
  if (!people) errors.partySize = "Indica un número entero positivo de personas.";

  if (errors.date || errors.partySize) return { status: "invalid", fields, errors };
  return { status: "valid", fields, errors, criteria: { date: calendarDate, partySize: size } };
}
