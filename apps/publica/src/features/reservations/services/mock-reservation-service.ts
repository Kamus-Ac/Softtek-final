import { randomUUID } from "node:crypto";
import type { AvailabilityService } from "@/features/availability/services/availability-service";
import { queryAvailability } from "@/features/availability/services/query-availability";
import { formatLocalDate, getLocalDateFormatter, parseSlotInstant } from "@/features/availability/utils/availability-date";
import { readAvailabilitySearch } from "@/features/availability/utils/availability-params";
import type { RestaurantService } from "@/features/restaurants/services/restaurant-service";
import { readReservationSelection, validateReservationContact } from "../utils/reservation-validation";
import type { ReservationService } from "./reservation-service";

export function createMockReservationService({ restaurants, availability, now = Date.now, newId = randomUUID }: {
  restaurants: Pick<RestaurantService, "getBySlug">;
  availability: AvailabilityService;
  now?: () => number;
  newId?: () => string;
}): ReservationService {
  return {
    async create(request) {
      const selection = readReservationSelection(request?.selection);
      if (!selection || typeof request.restaurantSlug !== "string" || !request.restaurantSlug
        || !request.contact || !validateReservationContact(request.contact).contact) return { status: "invalid" };

      try {
        const restaurant = await restaurants.getBySlug(request.restaurantSlug);
        if (!restaurant || restaurant.id !== selection.restaurantId || restaurant.timeZone !== selection.timeZone) {
          return { status: "invalid" };
        }
        const formatter = getLocalDateFormatter(restaurant.timeZone);
        if (!formatter) return { status: "error" };
        const requestedAt = now();
        const today = formatLocalDate(requestedAt, formatter);
        const { date, partySize, slot } = selection;
        const criteria = readAvailabilitySearch({ date, partySize: String(partySize) }, today);
        if (criteria.status !== "valid") return { status: "invalid" };
        const instant = parseSlotInstant(slot.startsAt);
        if (instant === null || instant <= requestedAt) return { status: "unavailable" };

        const outcome = await queryAvailability(availability, { ...criteria.criteria, restaurantId: restaurant.id },
          restaurant.timeZone, requestedAt);
        if (outcome.status !== "ready") return { status: "error" };
        const option = outcome.options.slots.find(({ id, startsAt }) => id === slot.id && startsAt === slot.startsAt);
        if (!option || instant <= now()) return { status: "unavailable" };

        const id = newId();
        return {
          status: "confirmed", restaurantName: restaurant.name, date, timeZone: restaurant.timeZone, option,
          reservation: { id, restaurantId: restaurant.id, partySize, startsAt: option.startsAt, bookedBy: { kind: "guest" },
            status: "confirmed", confirmationReference: `DEMO-${id.replaceAll("-", "").toUpperCase()}` },
        };
      } catch {
        return { status: "error" };
      }
    },
  };
}
