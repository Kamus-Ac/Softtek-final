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
