import type { AvailabilityOptions, AvailabilityQuery, AvailabilityResult, AvailabilitySlot } from "../types/availability";
import { formatLocalDate, getLocalDateFormatter, parseCalendarDate, parseSlotInstant } from "../utils/availability-date";
import type { AvailabilityService } from "./availability-service";

type AvailabilityOutcome =
  | { status: "ready"; options: AvailabilityOptions }
  | { status: "incompatible" }
  | { status: "error"; cause: unknown };

function projectAvailability(
  result: AvailabilityResult | null, query: AvailabilityQuery, timeZone: string, now: number,
): AvailabilityOptions | null {
  const dateFormatter = getLocalDateFormatter(timeZone);
  const responseDateFormatter = result && getLocalDateFormatter(result.timeZone);
  if (!dateFormatter || !responseDateFormatter || !result || result.query?.restaurantId !== query.restaurantId
      || result.query.date !== query.date || result.query.partySize !== query.partySize || !Array.isArray(result.slots)
      || dateFormatter.resolvedOptions().timeZone !== responseDateFormatter.resolvedOptions().timeZone) return null;

  const calendarDay = parseCalendarDate(query.date);
  if (!calendarDay) return null;
  calendarDay.setUTCDate(calendarDay.getUTCDate() + 1);
  const nextDay = calendarDay.toISOString().split("T")[0];
  const timeOptions = { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
  const timeFormatter = new Intl.DateTimeFormat("es-MX", timeOptions);
  const preciseTimeFormatter = new Intl.DateTimeFormat("es-MX", {
    ...timeOptions, second: "2-digit", timeZoneName: "shortOffset",
  });
  const parsed = [];
  const keys = new Set<string>();
  const labelCounts = new Map<string, number>();
  for (const slot of result.slots as readonly AvailabilitySlot[]) {
    if (typeof slot?.startsAt !== "string" || (slot.id !== undefined && (typeof slot.id !== "string" || !slot.id.trim()))) {
      return null;
    }
    const instant = parseSlotInstant(slot.startsAt);
    if (instant === null) return null;
    const key = slot.id === undefined ? `instant:${slot.startsAt}` : `id:${slot.id}`;
    if (keys.has(key)) return null;
    keys.add(key);
    const localDate = formatLocalDate(instant, dateFormatter);
    if (localDate !== query.date && localDate !== nextDay) return null;
    if (instant <= now) continue;
    const label = timeFormatter.format(instant);
    const labelKey = `${localDate} ${label}`;
    labelCounts.set(labelKey, (labelCounts.get(labelKey) ?? 0) + 1);
    parsed.push({ key, startsAt: slot.startsAt, id: slot.id, instant, localDate, label, labelKey });
  }

  const slots = parsed.sort((left, right) => left.instant - right.instant)
    .map(({ key, startsAt, id, instant, localDate, label, labelKey }) => ({
      key, startsAt, ...(id !== undefined && { id }), localDate,
      label: ((labelCounts.get(labelKey) ?? 0) > 1 ? preciseTimeFormatter.format(instant) : label)
        + (localDate === query.date ? "" : " (día siguiente)"),
    }));
  return { query: { ...query }, timeZone, slots };
}

export async function queryAvailability(
  service: AvailabilityService, query: AvailabilityQuery, timeZone: string, now: number,
): Promise<AvailabilityOutcome> {
  let result;
  try {
    result = await service.getAvailability({ ...query });
  } catch (cause) {
    return { status: "error", cause };
  }
  const options = projectAvailability(result, query, timeZone, now);
  return options ? { status: "ready", options } : { status: "incompatible" };
}
