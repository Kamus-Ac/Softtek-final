import type { AvailabilityOption, AvailabilitySelection } from "@/features/availability/types/availability";
import type { Reservation, ReservationInput } from "../types/reservation";

export interface ReservationRequest {
  restaurantSlug: string;
  selection: AvailabilitySelection;
  contact: ReservationInput["contact"];
}

export type ReservationResult =
  | { status: "confirmed"; reservation: Extract<Reservation, { status: "confirmed" }>;
      restaurantName: string; date: string; timeZone: string; option: AvailabilityOption }
  | { status: "unavailable" | "invalid" | "error" };

export interface ReservationService {
  create(request: ReservationRequest): Promise<ReservationResult>;
}
