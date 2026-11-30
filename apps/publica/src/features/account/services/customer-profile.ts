import type { SessionResult } from "@/features/auth/types/auth";
import type { ReservationContact } from "@/features/reservations/types/reservation";
import { isContactEmail, isContactName, isContactPhone } from "@/lib/contact-fields";
import type { CustomerProfile } from "../types/customer-profile";

export type ProfileResult =
  | { status: "available"; profile: CustomerProfile }
  | { status: "unauthorized" | "expired" | "error" | "incompatible" };

export type ProfileUpdateState =
  | { status: "invalid"; errors: Partial<Record<"fullName" | "phone", string>> }
  | { status: "idle" | "unavailable" | "unauthorized" | "expired" | "error" };

export function readCustomerProfile(session: SessionResult): ProfileResult {
  if (session.status === "error" || session.status === "expired") return { status: session.status };
  if (session.status !== "active") return { status: "unauthorized" };
  const { customer } = session.session;
  if (!customer || typeof customer.id !== "string" || !customer.id.trim()
    || typeof customer.fullName !== "string" || !isContactName(customer.fullName.trim())
    || typeof customer.email !== "string" || !isContactEmail(customer.email.trim())
    || (customer.phone !== undefined && (typeof customer.phone !== "string" || !isContactPhone(customer.phone.trim())))) {
    return { status: "incompatible" };
  }
  const phone = customer.phone?.trim();
  return { status: "available", profile: { id: customer.id, fullName: customer.fullName.trim(),
    email: customer.email.trim(), ...(phone && { phone }) } };
}

export function getReservationContactFromSession(session: SessionResult): ReservationContact | undefined {
  const result = readCustomerProfile(session);
  if (result.status !== "available") return undefined;
  const { fullName, email, phone } = result.profile;
  return { fullName, email, ...(phone && { phone }) };
}

export function requestProfileUpdate(session: SessionResult, form: FormData): ProfileUpdateState {
  const result = readCustomerProfile(session);
  if (result.status !== "available") return { status: result.status === "incompatible" ? "error" : result.status };
  if (!(form instanceof FormData) || form.has("id") || form.has("customerId") || form.has("email")) {
    return { status: "invalid", errors: {} };
  }
  const names = form.getAll("fullName");
  const phones = form.getAll("phone");
  const errors: Extract<ProfileUpdateState, { status: "invalid" }>["errors"] = {};
  if (names.length !== 1 || typeof names[0] !== "string" || !isContactName(names[0].trim())) {
    errors.fullName = "Indica un nombre de hasta 120 caracteres.";
  }
  if (phones.length > 1 || (phones.length === 1 && (typeof phones[0] !== "string" || !isContactPhone(phones[0].trim())))) {
    errors.phone = "Usa de 7 a 15 dígitos. Puedes incluir + al inicio, espacios, paréntesis, puntos o guiones.";
  }
  if (errors.fullName || errors.phone) return { status: "invalid", errors };
  return { status: "unavailable" };
}
