import type { ReservationHistoryEntry } from "@/features/reservations/services/reservation-history-service";
import { demoCustomer } from "./auth";

const bookedBy = { kind: "customer", customerId: demoCustomer.id } as const;

export const demoReservationHistory = [
  { reservation: { id: "demo-history-confirmed", restaurantId: "rest-casa-oliva", startsAt: "2036-06-12T19:00:00Z",
    partySize: 2, bookedBy, status: "confirmed", confirmationReference: "DEMO-HISTORIAL-OLIVA" } },
  { reservation: { id: "demo-history-pending", restaurantId: "rest-raiz-norte", startsAt: "2036-06-13T21:00:00Z",
    partySize: 4, bookedBy, status: "pending" } },
  { reservation: { id: "demo-history-earlier", restaurantId: "rest-kumo", startsAt: "2025-06-13T23:30:00Z",
    partySize: 3, bookedBy, status: "confirmed", confirmationReference: "DEMO-HISTORIAL-KUMO" } },
  { reservation: { id: "demo-history-cancelled", restaurantId: "rest-casa-oliva", startsAt: "2036-06-14T19:00:00Z",
    partySize: 2, bookedBy, status: "cancelled", confirmationReference: "DEMO-HISTORIAL-CANCELADA" } },
] as const satisfies readonly ReservationHistoryEntry[];
