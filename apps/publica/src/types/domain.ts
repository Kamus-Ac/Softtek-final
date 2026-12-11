export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  restaurantId?: string | null;
}
export interface Session {
  accessToken: string;
  user: User;
}
export interface Product {
  id: string;
  name: string;
  category: string;
  description: string;
  priceCents: number;
  /** Foto del platillo (https://… o /platillos/…); vacía = ícono. */
  imageUrl?: string;
}
export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  city: string;
  cuisine: string;
  address: string;
  description: string;
  openingTime: string;
  closingTime: string;
  menu: Product[];
  /** Foto de portada (https://… o /restaurantes/<slug>.webp); vacía = logo o color. */
  imageUrl?: string;
  /** Solo en el directorio: si tiene página publicada (y por tanto es navegable). */
  published?: boolean;
  /** Solo en el directorio: % de mesas ocupadas ahora, o null si no hay mesas. */
  occupancy?: number | null;
}
export interface PublishedPage {
  html: string;
  css: string;
  publishedAt: string;
}
export interface AvailableTable {
  id: string;
  label: string;
  seats: number;
}
export interface Reservation {
  id: string;
  name: string;
  email?: string;
  guests: number;
  startsAt: string;
  tableLabel: string;
  status: string;
  restaurant: Restaurant;
  confirmationUrl?: string;
}
export interface ReservationCreated {
  id: string;
  token: string;
  confirmationUrl: string;
}
/** Estado público de una mesa: libre ahora, con clientes, o en limpieza/bloqueada. */
/**
 * Mesa tal como la pinta el plano compartido con Gestión
 * (`features/floor-scene`, copia de `apps/gestion/src/features/floor`).
 */
export interface Table {
  id: string;
  label: string;
  seats: number;
  status: string;
  availability?: 'ready' | 'cleaning' | 'blocked';
}
export type LiveTableStatus = 'free' | 'occupied' | 'unavailable';
export interface LiveTable {
  id: string;
  label: string;
  seats: number;
  status: LiveTableStatus;
}
export interface FloorPlacement {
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
  tables: FloorPlacement[];
}
/** `GET /public/restaurants/{slug}/floor`: aforo en vivo y plano público. */
export interface LiveFloor {
  occupancy: number | null;
  totalTables: number;
  freeTables: number;
  tables: LiveTable[];
  areas: FloorArea[];
  updatedAt: string;
}
