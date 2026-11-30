import "server-only";

import type { AvailabilityService } from "@/features/availability/services/availability-service";
import { mockAvailabilityService } from "@/features/availability/services/mock-availability-service";
import { mockPublishedPageService } from "@/features/page-builder/services/mock-published-page-service";
import type { PublishedPageService } from "@/features/page-builder/services/published-page-service";
import { createMockReservationService } from "@/features/reservations/services/mock-reservation-service";
import { createMockReservationHistoryService } from "@/features/reservations/services/mock-reservation-history-service";
import type { ReservationHistoryService } from "@/features/reservations/services/reservation-history-service";
import type { ReservationService } from "@/features/reservations/services/reservation-service";
import { mockRestaurantService } from "@/features/restaurants/services/mock-restaurant-service";
import type { RestaurantService } from "@/features/restaurants/services/restaurant-service";

export const dataServices: {
  restaurants: RestaurantService;
  availability: AvailabilityService;
  publishedPages: PublishedPageService;
  reservations: ReservationService;
  reservationHistory: ReservationHistoryService;
} = {
  restaurants: mockRestaurantService,
  availability: mockAvailabilityService,
  publishedPages: mockPublishedPageService,
  reservations: createMockReservationService({ restaurants: mockRestaurantService, availability: mockAvailabilityService }),
  reservationHistory: createMockReservationHistoryService(),
};
