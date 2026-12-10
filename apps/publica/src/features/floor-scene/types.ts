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
  visual?: {
    revision: number;
    updatedAt: string;
    source: 'manual';
    places: PlaceObservation[];
  } | null;
  meal?: {
    phase: 'unknown' | 'dining' | 'finishing';
    revision: number;
    updatedAt: string;
  } | null;
}
export type PlaceStatus = 'waiting' | 'eating' | 'finished' | 'dirty' | 'clear';
export interface PlaceObservation {
  place: number;
  state: PlaceStatus;
}
export interface ServiceOrder {
  id: string;
  revision?: number;
  item: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  readyPreparations?: number | null;
  servedPreparations?: number | null;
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
  serviceOrders?: ServiceOrder[];
  upcomingReservation?: UpcomingReservation | null;
}
export interface UpcomingReservation {
  id: string;
  name: string;
  guests: number;
  startsAt: string;
  endsAt: string;
}
export interface FloorState {
  schemaVersion: 1;
  serverNow: string;
  tables: FloorTable[];
}
