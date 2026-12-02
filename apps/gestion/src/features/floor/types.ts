export interface Placement {
  tableId: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  rotation: number;
  shape: 'rectangle' | 'round';
}
export interface FloorArea {
  id: string;
  name: string;
  width: number;
  depth: number;
  tables: Placement[];
}
export interface FloorLayout {
  schemaVersion: 1;
  revision: number;
  units: 'm';
  areas: FloorArea[];
  updatedAt: string | null;
}
export interface ActiveVisit {
  id: string;
  openedAt: string;
  firstServiceAt: string | null;
  guestCount: number | null;
  guestSource: 'manual' | 'reservation' | null;
  guestUpdatedAt: string | null;
}
export interface FloorTable {
  id: string;
  label: string;
  seats: number;
  status: string;
  occupiedAt: string | null;
  lastServiceAt: string | null;
  availability: 'ready' | 'cleaning' | 'blocked';
  reason: string;
  assignedWaiterId: string | null;
  assignedWaiterName: string | null;
  controlRevision: number;
  activeOrders: number;
  activeVisit: ActiveVisit | null;
}
export interface FloorState {
  schemaVersion: 1;
  serverNow: string;
  tables: FloorTable[];
}
