import type { AvailabilityResult } from "@/features/availability/types/availability";
import { routes } from "@/config/routes";
import type { MenuWidgetOptions } from "../types/menu-widget";
import type { AvailabilityExample, RestaurantPageContext, RestaurantWidgetOptions } from "../types/restaurant-widgets";

export { formatOpeningHours, isPublicRestaurantImage as isLocalMenuImage } from "@/features/restaurants/utils/restaurant-display";

export function projectAvailabilityExample(
  date: string, partySize: number, result: AvailabilityResult | null,
): AvailabilityExample {
  if (!result) return { date, partySize, times: null };
  const formatter = new Intl.DateTimeFormat("es-MX", {
    timeZone: result.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  return { date, partySize, times: result.slots.map(({ startsAt }) => formatter.format(new Date(startsAt))) };
}

export function describeAvailability(times: AvailabilityExample["times"]): string {
  if (times === null) return "Sin datos de disponibilidad.";
  return times.length ? times.join(" · ") : "Sin horarios disponibles.";
}

export function getReservationPath(context: Pick<RestaurantPageContext, "slug"> | null) {
  return context ? routes.reserve(context.slug) : null;
}

export function getMenuHeading(title: MenuWidgetOptions["menuTitle"], context: RestaurantPageContext | null) {
  return title.trim() || context?.menu?.name || context?.name || "Menú";
}

export function getLocationRows(location: RestaurantPageContext["location"], options: RestaurantWidgetOptions<"restaurant-location">) {
  const { city, state, country } = location;
  return [
    ...(options.showCity && city ? [{ label: "Ciudad", value: city }] : []),
    ...(options.showState && state ? [{ label: "Estado", value: state }] : []),
    ...(options.showCountry && country ? [{ label: "País", value: country }] : []),
  ];
}

export function getContactRows(contact: RestaurantPageContext["contact"], options: RestaurantWidgetOptions<"restaurant-contact">) {
  const { phone, email, websiteUrl } = contact ?? {};
  return [
    ...(options.showPhone && phone ? [{ label: "Teléfono", value: phone }] : []),
    ...(options.showEmail && email ? [{ label: "Correo electrónico", value: email }] : []),
    ...(options.showWebsite && websiteUrl ? [{ label: "Sitio web", value: websiteUrl }] : []),
  ];
}

export function getAvailabilityRows(examples: readonly AvailabilityExample[]) {
  return examples.map(({ date, partySize, times }) => ({
    label: `${date} · ${partySize} ${partySize === 1 ? "persona" : "personas"}`,
    value: describeAvailability(times),
  }));
}
