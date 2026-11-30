import { mockAvailability } from "@/mocks/availability";
import { mockRestaurants } from "@/mocks/restaurants";
import type { AvailabilityService } from "./availability-service";
import { parseCalendarDate } from "../utils/availability-date";

export const mockAvailabilityService: AvailabilityService = {
  async getAvailability(query) {
    const { restaurantId, date, partySize } = query;
    const calendarDate = parseCalendarDate(date);
    if (!calendarDate) throw new RangeError("Indica una fecha existente con el formato YYYY-MM-DD.");

    if (!restaurantId.trim() || !Number.isSafeInteger(partySize) || partySize < 1) {
      throw new RangeError("Indica un restaurante y un número entero positivo de personas.");
    }

    const restaurant = mockRestaurants.find(({ id }) => id === restaurantId);
    if (!restaurant) return null;

    const scenario = mockAvailability[restaurantId];
    const slots = scenario?.weekdays.includes(calendarDate.getUTCDay())
      ? scenario.slots
          .filter(({ maxPartySize }) => partySize <= maxPartySize)
          .map(({ utcTime }) => ({ startsAt: `${date}T${utcTime}Z` }))
      : [];

    return { query: { ...query }, timeZone: restaurant.timeZone, slots };
  },
};
