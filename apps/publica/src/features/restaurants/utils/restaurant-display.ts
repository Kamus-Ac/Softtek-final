import type { MenuItem } from "../types/menu";
import type { OpeningHours } from "../types/opening-hours";

const weekdays = [
  ["monday", "Lunes"], ["tuesday", "Martes"], ["wednesday", "Miércoles"], ["thursday", "Jueves"],
  ["friday", "Viernes"], ["saturday", "Sábado"], ["sunday", "Domingo"],
] as const;

export function formatOpeningHours(hours: OpeningHours | null, showClosedDays: boolean) {
  if (!hours) return [];
  return weekdays.flatMap(([key, label]) => {
    const day = hours[key];
    if (day.status === "closed") return showClosedDays ? [{ label, value: "Cerrado" }] : [];
    return [{
      label,
      value: day.intervals.map(({ opensAt, closesAt, closesNextDay }) =>
        `${opensAt}–${closesAt}${closesNextDay ? " (día siguiente)" : ""}`).join(" · "),
    }];
  });
}

export function formatMenuPrice({ amountMinor, currency }: MenuItem["price"]) {
  const formatter = new Intl.NumberFormat("es-MX", { style: "currency", currency, currencyDisplay: "code" });
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const scale = BigInt(10 ** decimals);
  const amount = BigInt(amountMinor);
  const whole = amount / scale;
  const fraction = String(amount % scale).padStart(decimals, "0");
  return formatter.formatToParts(whole)
    .map(({ type, value }) => type === "fraction" ? fraction : value)
    .join("");
}

export function isPublicRestaurantImage(url: string) {
  return /^\/images\/(?:[\w-]+\/)*[\w-]+\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(url);
}
