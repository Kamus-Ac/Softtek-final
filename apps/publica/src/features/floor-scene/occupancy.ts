import type { Table } from '@/types/domain';
import type { FloorArea, FloorLayout } from './types';

export {
  occupancy,
  occupancyColors,
  reservationTime,
  type Occupancy,
  type OccupancyKind,
} from './service-signals';

/**
 * Distribución provisional (no se guarda) para que 2D y 3D funcionen antes de
 * que la gerencia dibuje el plano: las mesas activas en una cuadrícula.
 */
export function automaticArea(tables: Table[]): FloorArea | null {
  if (!tables.length) return null;
  const columns = Math.min(4, Math.ceil(Math.sqrt(tables.length)));
  const rows = Math.ceil(tables.length / columns);
  const cellX = 2.6;
  const cellZ = 2.4;
  return {
    id: 'auto',
    name: 'Salón (distribución automática)',
    width: columns * cellX,
    depth: rows * cellZ,
    tables: tables.map((table, index) => {
      const large = (table.seats || 0) > 4;
      const round = (table.seats || 0) <= 2;
      const size = round ? 0.9 : large ? 1.6 : 1.2;
      return {
        tableId: table.id,
        x: (index % columns) * cellX + cellX / 2,
        z: Math.floor(index / columns) * cellZ + cellZ / 2,
        width: size,
        depth: round ? size : 0.9,
        rotation: 0,
        shape: round ? 'round' : 'rectangle',
      };
    }),
  };
}

export function automaticLayout(tables: Table[]): FloorLayout | null {
  const area = automaticArea(tables);
  return area
    ? {
        schemaVersion: 1,
        revision: 0,
        units: 'm',
        areas: [area],
        updatedAt: null,
      }
    : null;
}
