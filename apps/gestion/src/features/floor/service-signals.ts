import type { Table } from '@/types/domain';
import type { FloorTable, ServiceOrder } from './types';

// La ocupación vive aquí (sin imports en tiempo de ejecución) para que las
// pruebas de Node carguen este módulo; occupancy.ts la reexporta.
export type OccupancyKind =
  'free' | 'reserved' | 'occupied' | 'cleaning' | 'blocked';

/** Un único color por ocupación para la vista 2D, la maqueta 3D y la lista. */
export const occupancyColors: Record<OccupancyKind, string> = {
  free: '#7caf94',
  reserved: '#7f8fd1',
  occupied: '#d7ac66',
  cleaning: '#b3b7b2',
  blocked: '#a2aaa3',
};

export interface Occupancy {
  kind: OccupancyKind;
  label: string;
  /** Texto corto para el plano, p. ej. "Reservada 20:30". */
  short: string;
  color: string;
  reservation: FloorTable['upcomingReservation'] | null;
}

const clock = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'America/Mexico_City',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function reservationTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? clock.format(date) : '';
}

/**
 * Ocupación derivada de la misma fuente en todas las vistas: una mesa con
 * visita abierta o estado distinto de libre está ocupada; si está libre y
 * tiene una reserva confirmada próxima, se muestra como reservada.
 */
export function occupancy(table: Table, operation?: FloorTable): Occupancy {
  const op = operation || (table as Partial<FloorTable>);
  const reservation = op.upcomingReservation || null;
  if (op.availability === 'cleaning' || op.availability === 'blocked') {
    const label = op.availability === 'cleaning' ? 'En limpieza' : 'Bloqueada';
    return {
      kind: op.availability,
      label,
      short: label,
      color: occupancyColors[op.availability],
      reservation,
    };
  }
  if (table.status !== 'free' || !!op.activeVisit)
    return {
      kind: 'occupied',
      label: 'Ocupada',
      short: 'Ocupada',
      color: occupancyColors.occupied,
      reservation,
    };
  if (reservation) {
    const time = reservationTime(reservation.startsAt);
    return {
      kind: 'reserved',
      label:
        'Reserva próxima' +
        (time ? ' · ' + time : '') +
        ' · ' +
        reservation.guests +
        (reservation.guests === 1 ? ' persona' : ' personas'),
      short: 'Reservada' + (time ? ' ' + time : ''),
      color: occupancyColors.reserved,
      reservation,
    };
  }
  return {
    kind: 'free',
    label: 'Libre',
    short: 'Libre',
    color: occupancyColors.free,
    reservation,
  };
}

export const signalPalette: Record<string, string> = {
  clearing: '#986b38',
  missing: '#b18333',
  attention: '#b94b38',
  urgent: '#b94b38',
  ready: '#7c4fa6',
  welcome: '#ba7230',
  bill: '#326d99',
  pending: '#b18333',
  finishing: '#397e88',
  dining: '#448268',
  served: '#448268',
  unknown: '#727b78',
  free: '#789582',
  reserved: occupancyColors.reserved,
  cleaning: '#8a7768',
  blocked: '#727b78',
};
export type ServiceSignal = {
  kind: string;
  label: string;
  verb: string;
  priority: number;
  color: string;
  detail: string;
  anchor?: string | null;
  ready: ServiceOrder[];
  partialReady: ServiceOrder[];
  pending: ServiceOrder[];
  served: ServiceOrder[];
  known: boolean;
};
export function serviceSignal(
  table: Table,
  now: number,
  thresholdSeconds: number,
): ServiceSignal {
  const op = table as Partial<FloorTable>;
  const orders = op.serviceOrders;
  const ready = orders?.filter((row) => row.status === 'ready') || [];
  const partialReady =
    orders?.filter(
      (row) =>
        ['new', 'preparing'].includes(row.status) &&
        (row.readyPreparations ?? 0) > 0,
    ) || [];
  const hasPartialDelivery = orders?.some(
    (row) => (row.servedPreparations ?? 0) > 0,
  );
  const pending =
    orders?.filter((row) => ['new', 'preparing'].includes(row.status)) || [];
  const served = orders?.filter((row) => row.status === 'served') || [];
  const visit = op.activeVisit;
  const dirty =
    visit?.visual?.places.filter((row) => row.state === 'dirty') || [];
  const unserved =
    visit?.visual?.places.filter((row) => row.state === 'waiting') || [];
  const anchor = visit?.openedAt || op.occupiedAt;
  const age = anchor ? (now - Date.parse(anchor)) / 1000 : NaN;
  const waiting =
    table.status !== 'free' &&
    table.status !== 'bill' &&
    !visit?.firstServiceAt &&
    (table.status === 'waiting' ||
      (!!visit && !visit.firstServiceAt && !orders?.length) ||
      (orders?.length === 0 && !visit?.firstServiceAt));
  const overdue =
    waiting && Number.isFinite(age) && age >= Math.max(1, thresholdSeconds);
  let kind = 'unknown',
    label = 'Revisar mesa',
    verb = 'Ver mesa',
    priority = 8;
  let detail = 'Sin información suficiente para sugerir una acción.';
  let since: string | null | undefined = anchor;
  if (op.availability && op.availability !== 'ready') {
    kind = op.availability;
    label = kind === 'cleaning' ? 'En limpieza' : 'Bloqueada';
    detail = op.reason || 'No asignar nuevos comensales.';
    priority = 10;
  } else if (overdue) {
    kind = 'urgent';
    label = 'Atender primero';
    verb = 'Tomar pedido';
    priority = 0;
    detail = 'Primera atención pendiente; supera el umbral configurado.';
  } else if (ready.length) {
    kind = 'ready';
    label = 'Listo para llevar';
    verb = 'Confirmar entrega';
    priority = 1;
    detail = ready[0].item;
    since = ready[0].updatedAt;
  } else if (partialReady.length) {
    kind = 'ready';
    label = 'Unidades listas para llevar';
    verb = 'Revisar unidades listas';
    priority = 1;
    detail =
      partialReady.reduce((sum, row) => sum + (row.readyPreparations ?? 0), 0) +
      ' preparaciones listas · ' +
      partialReady.map((row) => row.item).join(' · ');
    since = partialReady[0].updatedAt;
  } else if (waiting) {
    kind = 'welcome';
    label = 'Tomar pedido';
    verb = 'Tomar pedido';
    priority = 2;
    detail = 'Acercarse a la mesa para registrar su pedido.';
  } else if (table.status === 'waiting' && visit?.firstServiceAt) {
    kind = 'attention';
    label = 'Revisar atención';
    verb = 'Ver mesa';
    priority = 2;
    detail = 'Ya hubo primera atención; hay una señal posterior de espera.';
    since = op.lastServiceAt || visit.firstServiceAt;
  } else if (table.status === 'bill') {
    kind = 'bill';
    label = 'Pide la cuenta';
    verb = 'Revisar cuenta';
    priority = 3;
    detail = 'Revisa consumos antes de registrar un cobro.';
    since = null; // There is no request-bill timestamp in the current contract.
  } else if (dirty.length) {
    kind = 'clearing';
    label = 'Recoger platos';
    verb = 'Confirmar recogida';
    priority = 3.5;
    detail =
      dirty.length + ' lugares con plato por recoger · observación manual.';
    since = visit?.visual?.updatedAt;
  } else if (unserved.length) {
    kind = 'missing';
    label = 'Revisar lugares sin comida';
    verb = 'Ver mesa';
    priority = 4;
    detail =
      'Esperando según personal: ' +
      unserved.map((row) => 'lugar ' + row.place).join(', ') +
      (pending.length
        ? '. Pedidos pendientes: ' + pending.map((row) => row.item).join(' · ')
        : '. Verifica la entrega registrada.');
    since = visit?.visual?.updatedAt;
  } else if (pending.length) {
    kind = 'pending';
    label =
      served.length || hasPartialDelivery ? 'Falta entregar' : 'En cocina';
    verb = 'Ver pendientes';
    priority = 4;
    detail = pending.map((row) => row.item).join(' · ');
    since = pending[0].createdAt;
  } else if (visit?.meal?.phase === 'finishing') {
    kind = 'finishing';
    label = 'Terminando';
    verb = 'Ver mesa';
    priority = 5;
    detail =
      'Confirmado por el personal; ofrecer cierre, sin cobrar automáticamente.';
    since = visit.meal.updatedAt;
  } else if (visit?.meal?.phase === 'dining') {
    kind = 'dining';
    label = 'Comiendo';
    verb = 'Ver mesa';
    priority = 6;
    detail = 'Confirmado por el personal. No es una detección de cámara.';
    since = visit.meal.updatedAt;
  } else if (served.length) {
    kind = 'served';
    label = 'Entrega registrada';
    verb = 'Ver mesa';
    priority = 7;
    detail =
      'No se conoce el avance de comida. Puedes confirmarlo manualmente.';
    since = served[served.length - 1].updatedAt;
  } else if (occupancy(table, op as FloorTable).kind === 'reserved') {
    const booking = op.upcomingReservation!;
    kind = 'reserved';
    label = 'Reserva próxima';
    verb = 'Ver mesa';
    priority = 8.5;
    detail =
      occupancy(table, op as FloorTable).label.replace(
        'Reserva próxima · ',
        '',
      ) +
      ' · ' +
      booking.name +
      '. Mantén la mesa libre para su llegada.';
    since = booking.startsAt;
  } else if (table.status === 'free') {
    kind = 'free';
    label = 'Disponible';
    verb = 'Abrir mesa';
    priority = 9;
    detail = 'Lista para recibir comensales.';
    since = null;
  }
  return {
    kind,
    label,
    verb,
    priority,
    color: signalPalette[kind],
    detail,
    anchor: since,
    ready,
    partialReady,
    pending,
    served,
    known: orders !== undefined,
  };
}
export function serviceQueue(
  tables: Table[],
  now: number,
  thresholdSeconds: number,
) {
  return tables
    .map((table) => ({
      table,
      signal: serviceSignal(table, now, thresholdSeconds),
    }))
    .sort(
      (a, b) =>
        a.signal.priority - b.signal.priority ||
        (Date.parse(a.signal.anchor || '') || Infinity) -
          (Date.parse(b.signal.anchor || '') || Infinity) ||
        a.table.label.localeCompare(b.table.label, 'es', { numeric: true }),
    );
}
