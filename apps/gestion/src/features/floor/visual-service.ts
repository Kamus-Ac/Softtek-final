import type { FloorTable, Placement } from './types';
import type { Table } from '@/types/domain';

/** Schematic seating only: never infer dishes or attendance from product quantities. */
export function seatingPlan(
  placement: Placement,
  table: Table,
  operation?: FloorTable,
) {
  const guests = Math.min(operation?.activeVisit?.guestCount ?? 0, 8);
  const count = Math.min(Math.max(table.seats || 0, guests), 8);
  const yaw = (-placement.rotation * Math.PI) / 180;
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    const localX = Math.cos(angle) * (placement.width / 2 + 0.43);
    const localZ = Math.sin(angle) * (placement.depth / 2 + 0.43);
    const x = placement.x + localX * Math.cos(yaw) + localZ * Math.sin(yaw);
    const z = placement.z - localX * Math.sin(yaw) + localZ * Math.cos(yaw);
    const px = Math.cos(angle) * Math.max(0.04, placement.width / 2 - 0.2);
    const pz = Math.sin(angle) * Math.max(0.04, placement.depth / 2 - 0.2);
    return {
      place: index + 1,
      guest: index < guests,
      x,
      z,
      yaw: Math.atan2(placement.x - x, placement.z - z),
      plateX: placement.x + px * Math.cos(yaw) + pz * Math.sin(yaw),
      plateZ: placement.z - px * Math.sin(yaw) + pz * Math.cos(yaw),
      state:
        operation?.activeVisit?.visual?.places.find(
          (row) => row.place === index + 1,
        )?.state || 'unknown',
    };
  });
}
