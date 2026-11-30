import "server-only";

import type { AvailabilityService } from "@/features/availability/services/availability-service";
import { mockAvailabilityService } from "@/features/availability/services/mock-availability-service";
import { mockPublishedPageService } from "@/features/page-builder/services/mock-published-page-service";
import type { PublishedPageService } from "@/features/page-builder/services/published-page-service";
import { mockRestaurantService } from "@/features/restaurants/services/mock-restaurant-service";
import type { RestaurantService } from "@/features/restaurants/services/restaurant-service";

export const dataServices: {
  restaurants: RestaurantService;
  availability: AvailabilityService;
  publishedPages: PublishedPageService;
} = {
  restaurants: mockRestaurantService,
  availability: mockAvailabilityService,
  publishedPages: mockPublishedPageService,
};
