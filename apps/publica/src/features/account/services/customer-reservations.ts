import { formatLocalDate, getLocalDateFormatter, parseSlotInstant } from "@/features/availability/utils/availability-date";
import type { ReservationHistoryEntry, ReservationHistoryService } from "@/features/reservations/services/reservation-history-service";
import type { ReservationStatus } from "@/features/reservations/types/reservation";
import type { RestaurantService } from "@/features/restaurants/services/restaurant-service";

export const reservationTabs = [
  { id: "proximas", label: "Próximas" },
  { id: "historial", label: "Historial" },
  { id: "todas", label: "Todas" },
] as const;

export type ReservationTab = (typeof reservationTabs)[number]["id"];

export function readReservationTab(value: string | string[] | undefined): ReservationTab {
  return value === "historial" || value === "todas" ? value : "proximas";
}

export interface CustomerReservation {
  id: string;
  startsAt: string;
  status: ReservationStatus;
  partySize: number;
  reference?: string;
  restaurantName?: string;
  restaurantSlug?: string;
  local?: { date: string; time: string; timeZone: string };
}

export type CustomerReservationsResult =
  | { status: "ready"; entries: CustomerReservation[]; total: number }
  | { status: "incompatible" | "error" };

function formatLocalSchedule(instant: number, timeZone: string | undefined) {
  const dateFormatter = timeZone ? getLocalDateFormatter(timeZone) : null;
  if (!dateFormatter || !timeZone) return undefined;
  const timeFormatter = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  return { date: formatLocalDate(instant, dateFormatter), time: timeFormatter.format(instant), timeZone };
}

export async function loadCustomerReservations(
  history: ReservationHistoryService,
  restaurants: Pick<RestaurantService, "list" | "getBySlug">,
  customerId: string, tab: ReservationTab, now: number,
): Promise<CustomerReservationsResult> {
  if (!customerId.trim()) return { status: "incompatible" };
  try {
    const result = await history.listForCustomer(customerId);
    if (result.status === "error") return { status: "error" };
    if (!Array.isArray(result.entries)) return { status: "incompatible" };
    const ids = new Set<string>();
    const upcoming: { entry: ReservationHistoryEntry; instant: number }[] = [];
    const past: typeof upcoming = [];
    for (const entry of result.entries as readonly ReservationHistoryEntry[]) {
      const reservation = entry?.reservation;
      if (!reservation || reservation.bookedBy?.kind !== "customer" || reservation.bookedBy.customerId !== customerId
        || typeof reservation.id !== "string" || !reservation.id || ids.has(reservation.id)
        || typeof reservation.restaurantId !== "string" || !reservation.restaurantId
        || !["pending", "confirmed", "cancelled"].includes(reservation.status)
        || !Number.isSafeInteger(reservation.partySize) || reservation.partySize < 1) return { status: "incompatible" };
      const instant = typeof reservation.startsAt === "string" ? parseSlotInstant(reservation.startsAt) : null;
      if (instant === null) return { status: "incompatible" };
      ids.add(reservation.id);
      (reservation.status === "cancelled" || instant <= now ? past : upcoming).push({ entry, instant });
    }
    const ascending = (a: { instant: number }, b: { instant: number }) => a.instant - b.instant;
    upcoming.sort(ascending);
    past.sort((a, b) => ascending(b, a));
    const visible = tab === "proximas" ? upcoming : tab === "historial" ? past : [...upcoming, ...past];
    if (!visible.length) return { status: "ready", entries: [], total: ids.size };

    const catalog = new Map((await restaurants.list()).map(({ id, ...summary }) => [id, summary]));
    const restaurantIds = new Set(visible.map(({ entry }) => entry.reservation.restaurantId));
    const details = new Map(await Promise.all([...restaurantIds].map(async (id) => {
      const summary = catalog.get(id);
      const detail = summary && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(summary.slug)
        ? await restaurants.getBySlug(summary.slug) : null;
      return [id, detail && detail.id === id && detail.slug === summary?.slug ? detail : null] as const;
    })));
    const entries = visible.map(({ entry: { reservation, restaurantSnapshot }, instant }): CustomerReservation => {
      const detail = details.get(reservation.restaurantId);
      const summary = catalog.get(reservation.restaurantId);
      return {
        id: reservation.id, startsAt: reservation.startsAt, status: reservation.status, partySize: reservation.partySize,
        reference: reservation.confirmationReference?.trim() || undefined,
        restaurantName: detail?.name || restaurantSnapshot?.name || summary?.name,
        restaurantSlug: detail?.slug,
        local: formatLocalSchedule(instant, restaurantSnapshot?.timeZone) ?? formatLocalSchedule(instant, detail?.timeZone),
      };
    });
    return { status: "ready", entries, total: ids.size };
  } catch {
    return { status: "error" };
  }
}
