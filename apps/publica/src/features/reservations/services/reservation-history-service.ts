import type { TimeZone } from "@/types/date-time";
import type { Reservation } from "../types/reservation";

export interface ReservationHistoryEntry {
  reservation: Reservation;
  restaurantSnapshot?: { name?: string; timeZone?: TimeZone };
}

export type ReservationHistoryResult =
  | { status: "ready"; entries: readonly ReservationHistoryEntry[] }
  | { status: "error" };

export interface ReservationHistoryService {
  /** The caller supplies the customer ID from a server-verified session. */
  listForCustomer(customerId: string): Promise<ReservationHistoryResult>;
}
