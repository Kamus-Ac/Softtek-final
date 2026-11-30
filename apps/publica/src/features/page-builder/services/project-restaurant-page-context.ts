import type { Menu } from "@/features/restaurants/types/menu";
import type { RestaurantDetail } from "@/features/restaurants/types/restaurant";
import { formatMenuPrice, isPublicRestaurantImage } from "@/features/restaurants/utils/restaurant-display";
import type { MenuWidgetData } from "../types/menu-widget";
import type { AvailabilityExample, RestaurantPageContext } from "../types/restaurant-widgets";

function projectMenu(menu: Menu): MenuWidgetData {
  return {
    name: menu.name,
    categories: menu.categories.map(({ name, items }) => ({
      name,
      items: items.map(({ name, description, isAvailable, price, images }) => {
        const image = images?.find(({ url }) => isPublicRestaurantImage(url));
        return {
          name,
          description,
          isAvailable,
          priceLabel: formatMenuPrice(price),
          ...(image && { image: { url: image.url, alt: image.alt } }),
        };
      }),
    })),
  };
}

export function projectRestaurantPageContext(
  restaurant: RestaurantDetail,
  menu: Menu | null,
  availability: readonly AvailabilityExample[] = [],
): RestaurantPageContext {
  const { id, slug, name, openingHours, location, contact } = restaurant;
  const { address, city, state, country } = location;

  return {
    restaurantId: id, slug, name, hours: openingHours ?? null,
    location: { address, city, state, country },
    contact: contact ? { phone: contact.phone, email: contact.email, websiteUrl: contact.websiteUrl } : null,
    menu: menu ? projectMenu(menu) : null,
    availability,
  };
}
