import type { OffsetDateTime, TimeZone } from "@/types/date-time";

export interface AvailabilityQuery {
  restaurantId: string;
  /** Fecha YYYY-MM-DD en la zona horaria del restaurante. */
  date: string;
  partySize: number;
}

export interface AvailabilitySlot {
  id?: string;
  startsAt: OffsetDateTime;
}

export interface AvailabilityResult {
  query: AvailabilityQuery;
  timeZone: TimeZone;
  slots: readonly AvailabilitySlot[];
}

export interface AvailabilityOption extends AvailabilitySlot {
  key: string;
  label: string;
  localDate: string;
}

export interface AvailabilityOptions {
  query: AvailabilityQuery;
  timeZone: TimeZone;
  slots: readonly AvailabilityOption[];
}

/** Selección preliminar para revalidar antes de crear una reserva. */
export interface AvailabilitySelection extends AvailabilityQuery {
  timeZone: TimeZone;
  slot: AvailabilitySlot;
}
