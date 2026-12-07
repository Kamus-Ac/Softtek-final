import type { Order } from '@/types/domain';
import type { Accounts } from './accounts';

export type DocumentKind = 'command' | 'bill' | 'receipt';
export interface OrderDocument {
  kind: DocumentKind;
  id: string;
  orders: Order[];
  totalCents: number;
  accounts?: Accounts;
}

export function orderDocument(
  kind: DocumentKind,
  anchorId: string,
  orders: Order[],
): OrderDocument {
  const anchor = orders.find((order) => order.id === anchorId);
  if (!anchor) throw new Error('El pedido ya no está disponible.');
  if (kind === 'receipt' && anchor.status !== 'paid')
    throw new Error('El comprobante requiere un cobro demo registrado.');
  const selected =
    kind === 'bill'
      ? orders.filter(
          (order) =>
            order.tableId === anchor.tableId &&
            order.visitId === anchor.visitId &&
            !['paid', 'cancelled'].includes(order.status),
        )
      : [anchor];
  if (!selected.length)
    throw new Error('No hay pedidos pendientes para esta cuenta.');
  for (const order of selected) {
    if (!Number.isSafeInteger(order.totalCents) || order.totalCents < 0)
      throw new Error('El importe del pedido no es válido. Actualiza Pedidos.');
    if (order.items?.length) {
      const total = order.items.reduce((sum, line) => {
        if (
          !Number.isSafeInteger(line.quantity) ||
          line.quantity <= 0 ||
          !Number.isSafeInteger(line.priceCents) ||
          line.priceCents < 0
        )
          throw new Error('Una línea del pedido no tiene importes válidos.');
        return sum + line.quantity * line.priceCents;
      }, 0);
      if (total !== order.totalCents)
        throw new Error('Las líneas no coinciden con el total registrado.');
    }
  }
  selected.sort((a, b) => a.id.localeCompare(b.id));
  const totalCents = selected.reduce((sum, order) => sum + order.totalCents, 0);
  if (!Number.isSafeInteger(totalCents))
    throw new Error('El total de la cuenta supera el importe permitido.');
  return {
    kind,
    id:
      kind +
      '/' +
      selected
        .map((order) => order.id + ':r' + (order.revision ?? 0))
        .join('/'),
    orders: selected,
    totalCents,
  };
}
