import type { AvailabilityOptions, AvailabilitySelection } from "../types/availability";

export function selectAvailabilitySlot(options: AvailabilityOptions, key: string): AvailabilitySelection | null {
  const slot = options.slots.find((option) => option.key === key);
  if (!slot) return null;
  return {
    ...options.query,
    timeZone: options.timeZone,
    slot: { startsAt: slot.startsAt, ...(slot.id !== undefined && { id: slot.id }) },
  };
}
