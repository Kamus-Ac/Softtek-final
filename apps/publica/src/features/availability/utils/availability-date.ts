export function parseCalendarDate(date: string): Date | null {
  if (date.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000")) return null;
  const midnight = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().slice(0, 10) === date ? midnight : null;
}

export function getLocalDateFormatter(timeZone: string) {
  if (typeof timeZone !== "string" || !timeZone || /^[+-]/.test(timeZone)) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone, calendar: "gregory", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit",
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return null;
  }
}

export function formatLocalDate(instant: Date | number, formatter: Intl.DateTimeFormat) {
  const parts = formatter.formatToParts(instant);
  const part = (type: string) => parts.find((entry) => entry.type === type)!.value;
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}

const spanishDay = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "UTC" });

export function formatCalendarDate(date: string) {
  const midnight = parseCalendarDate(date);
  return midnight ? spanishDay.format(midnight) : date;
}

export function parseSlotInstant(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})[Tt](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match || match[0] !== value || !parseCalendarDate(match[1])) return null;
  const instant = Date.parse(value);
  return Number.isFinite(instant) ? instant : null;
}
