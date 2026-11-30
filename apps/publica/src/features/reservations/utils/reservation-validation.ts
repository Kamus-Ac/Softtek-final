import type { AvailabilitySelection } from "@/features/availability/types/availability";
import { getLocalDateFormatter, parseCalendarDate, parseSlotInstant } from "@/features/availability/utils/availability-date";
import type { ReservationContact } from "../types/reservation";

export const contactLimits = { fullName: 120, email: 254, phone: 32 } as const;
export type ContactErrors = Partial<Record<keyof ReservationContact, string>>;

function hasEmailFormat(email: string) {
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return false;
  const [local, domain] = email.split("@");
  return local.length <= 64 && !local.startsWith(".") && !local.endsWith(".") && !local.includes("..")
    && domain.split(".").every((label) => label.length <= 63 && /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(label));
}

export function validateReservationContact(input: {
  fullName?: unknown; email?: unknown; phone?: unknown;
}): { contact: ReservationContact; errors?: never } | { errors: ContactErrors; contact?: never } {
  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  const hasControl = (value: string) => Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
  const errors: ContactErrors = {};

  if (!fullName || fullName.length > contactLimits.fullName || hasControl(fullName)) {
    errors.fullName = "Indica un nombre de hasta 120 caracteres.";
  }
  if (email.length > contactLimits.email || hasControl(email) || !hasEmailFormat(email)) {
    errors.email = "Indica un correo electrónico válido de hasta 254 caracteres.";
  }
  const digits = phone.replace(/\D/g, "").length;
  if ((input.phone !== undefined && typeof input.phone !== "string")
    || (phone && (phone.length > contactLimits.phone || !/^\+?[\d ().-]+$/.test(phone) || digits < 7 || digits > 15))) {
    errors.phone = "Usa de 7 a 15 dígitos. Puedes incluir + al inicio, espacios, paréntesis, puntos o guiones.";
  }
  if (Object.keys(errors).length) return { errors };
  return { contact: { fullName, email, ...(phone && { phone }) } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function readReservationSelection(input: unknown): AvailabilitySelection | null {
  if (!isRecord(input) || !isRecord(input.slot)) return null;
  const { restaurantId, date, partySize, timeZone, slot } = input;
  const { id, startsAt } = slot;
  if (typeof restaurantId !== "string" || !restaurantId.trim() || restaurantId.length > 128
    || typeof date !== "string" || !parseCalendarDate(date)
    || typeof partySize !== "number" || !Number.isSafeInteger(partySize) || partySize < 1
    || typeof timeZone !== "string" || timeZone.length > 80 || !getLocalDateFormatter(timeZone)
    || typeof startsAt !== "string" || startsAt.length > 64 || parseSlotInstant(startsAt) === null
    || (id !== undefined && (typeof id !== "string" || !id.trim() || id.length > 128))) return null;

  return { restaurantId, date, partySize, timeZone, slot: { startsAt, ...(id !== undefined && { id }) } };
}

export function readReservationForm(data: FormData) {
  function getText(name: string) {
    const values = data.getAll(name);
    return values.length === 1 && typeof values[0] === "string" ? values[0] : null;
  }

  const rawSelection = getText("selection");
  const fullName = getText("fullName");
  const email = getText("email");
  const phone = data.has("phone") ? getText("phone") : undefined;
  if (!rawSelection || rawSelection.length > 1024 || fullName === null || email === null
    || phone === null || getText("consent") !== "demo") return null;

  let value: unknown;
  try {
    value = JSON.parse(rawSelection);
  } catch {
    return null;
  }
  const selection = readReservationSelection(value);
  const { contact } = validateReservationContact({ fullName, email, phone });
  return selection && contact ? { selection, contact } : null;
}
