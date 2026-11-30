import { demoReservationHistory } from "@/mocks/reservation-history";
import type { ReservationHistoryEntry, ReservationHistoryService } from "./reservation-history-service";

export function createMockReservationHistoryService(
  entries: readonly ReservationHistoryEntry[] = demoReservationHistory,
): ReservationHistoryService {
  return {
    async listForCustomer(customerId) {
      return { status: "ready", entries: structuredClone(entries.filter(({ reservation: { bookedBy } }) =>
        bookedBy.kind === "customer" && bookedBy.customerId === customerId)) };
    },
  };
}
