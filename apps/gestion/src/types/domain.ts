export type Role =
  'platform_admin' | 'owner' | 'gerente' | 'mesero' | 'cocina' | 'customer';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  restaurantId?: string | null;
  active?: boolean | number;
}
export interface Session {
  accessToken: string;
  user: User;
}
export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  city: string;
  cuisine: string;
  address: string;
  /** Foto de portada en Zomak-Go; vacía = color e inicial. */
  imageUrl?: string;
  description: string;
  openingTime: string;
  closingTime: string;
  thresholdSeconds: number;
  active: boolean | number;
}
export interface Table {
  id: string;
  label: string;
  seats: number;
  status: string;
  availability?: 'ready' | 'cleaning' | 'blocked';
}
export interface ProductChoice {
  id: string;
  name: string;
  priceDeltaCents: number;
  active: boolean;
}
export interface ProductOptionGroup {
  id: string;
  name: string;
  kind: 'variant' | 'extra';
  minSelections: number;
  maxSelections: number;
  choices: ProductChoice[];
}
export interface ProductOptions {
  revision: number;
  groups: ProductOptionGroup[];
}
export interface Product {
  id: string;
  name: string;
  category: string;
  description: string;
  priceCents: number;
  active: boolean | number;
  /** Foto del platillo (https://… o /platillos/…); vacía = ícono. */
  imageUrl?: string;
  options?: ProductOptions;
  orderable?: boolean;
}
export interface OrderItem {
  kitchen?: {
    profileRevision: number;
    allergens: string[] | null;
    stationLabel: string | null;
    estimatedMinutes: number | null;
  };
  id: string;
  position?: number;
  productId: string;
  name: string;
  quantity: number;
  priceCents: number;
  notes: string;
  choices: {
    kind?: 'variant' | 'extra';
    id: string;
    groupId: string;
    groupName: string;
    name: string;
    priceDeltaCents: number;
  }[];
}
export interface Order {
  production?: ProductionSummary | null;
  id: string;
  revision?: number;
  visitId?: string | null;
  tableId: string;
  tableLabel: string;
  item: string;
  status: string;
  notes: string;
  totalCents: number;
  createdAt: string;
  updatedAt?: string;
  items?: OrderItem[];
}
export interface ProductionLine {
  itemId: string;
  componentId: string;
  componentName: string;
  componentKind: 'dish' | 'extra';
  quantity: number;
  pending: number;
  preparing: number;
  ready: number;
  served: number;
  stationLabel: string | null;
  startedAt: string | null;
  readyAt?: string | null;
  servedAt?: string | null;
}
export interface ProductionSummary {
  lines: ProductionLine[];
  tracked: boolean;
  hasLegacyOptions: boolean;
  soldQuantity: number;
  quantity: number;
  pending: number;
  preparing: number;
  ready: number;
  served: number;
  startedAt: string | null;
}
export interface Reservation {
  id: string;
  tableId: string;
  tableLabel: string;
  name: string;
  email: string;
  guests: number;
  version?: string;
  startsAt: string;
  endsAt?: string | null;
  status: string;
}
export interface Reports {
  tables: number;
  occupied: number;
  activeOrders: number;
  revenueCents: number;
  reservations: number;
  alerts: number;
  averageFirstServiceSeconds: number | null;
}
export interface StockItem {
  productId: string;
  name: string;
  category: string;
  active: boolean;
  tracked: boolean;
  quantity: number;
  lowThreshold: number;
  status: 'untracked' | 'ok' | 'low' | 'sold_out';
  updatedAt: string | null;
}
export interface ServiceReportTable {
  tableId: string;
  label: string;
  visits: number;
  averageFirstServiceSeconds: number | null;
  maxFirstServiceSeconds: number | null;
  lateVisits: number;
  alerts: number;
  pendingAlerts: number;
  averageResponseSeconds: number | null;
}
export interface ServiceReport {
  date: string;
  timezone: string;
  thresholdSeconds: number;
  visits: number;
  servedVisits: number;
  averageFirstServiceSeconds: number | null;
  lateVisits: number;
  alerts: number;
  acknowledgedAlerts: number;
  pendingAlerts: number;
  averageResponseSeconds: number | null;
  tables: ServiceReportTable[];
  alertsByHour: { hour: number; alerts: number }[];
  recentAlerts: {
    id: string;
    tableId: string | null;
    label: string;
    source: string;
    occurredAt: string;
    acknowledgedAt: string | null;
    responseSeconds: number | null;
  }[];
}
export interface CashCloseRow {
  name: string;
  totalCents: number;
  quantity?: number;
  orders?: number;
}
export interface CashClose {
  date: string;
  timezone: string;
  paymentMode: 'demo';
  generatedAt: string;
  grossSalesCents: number;
  refundsCents: number;
  netSalesCents: number;
  collectedCents: number;
  paidOrders: number;
  cancelledOrders: number;
  closedVisits: number;
  averageTicketCents: number | null;
  byMethod: { method: string; label: string; totalCents: number }[];
  quickCheckoutCents: number;
  byProduct: CashCloseRow[];
  byStaff: CashCloseRow[];
  byHour: { hour: number; totalCents: number }[];
  openTables: number;
  pendingCents: number;
}
export interface VisionEvent {
  id: string;
  tableId: string | null;
  eventType: string;
  severity: string;
  source: string;
  payload: { inference?: boolean; secondsSinceService?: number };
  occurredAt: string;
  acknowledgedAt: string | null;
}
export interface Mail {
  id: string;
  recipient: string;
  subject: string;
  body: string;
  createdAt: string;
}
export interface Zone {
  id: string;
  tableId: string;
  points: [number, number][];
}
export interface Frame {
  index: number;
  name: string;
}
export interface VideoSource {
  kind: 'frames' | 'file' | 'camera';
  label: string;
  url: string;
}
export type Tab =
  | 'restaurants'
  | 'dashboard'
  | 'floor'
  | 'orders'
  | 'kitchen'
  | 'reservations'
  | 'alerts'
  | 'products'
  | 'vision'
  | 'page'
  | 'reports'
  | 'mail'
  | 'users'
  | 'settings';
export interface WorkspaceData {
  tables?: Table[];
  orders?: Order[];
  products?: Product[];
  reservations?: Reservation[];
  reservationFetchedAt?: string;
  users?: User[];
  reports?: Reports;
  events?: VisionEvent[];
  mail?: Mail[];
}
export type Modal =
  | { kind: 'table-detail'; table: Table; orders: Order[] }
  | { kind: 'table'; table?: Table }
  | { kind: 'product'; product?: Product }
  | { kind: 'order'; tables: Table[]; products: Product[]; tableId?: string }
  | { kind: 'reservation'; reservation?: Reservation; date?: string }
  | {
      kind: 'reservation-action';
      reservation: Reservation;
      action: 'arrived' | 'cancelled';
    }
  | { kind: 'user' | 'restaurant' };
