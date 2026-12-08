import type { Order } from '@/types/domain';

export const isClosedOrder = (order: Order) =>
  order.status === 'paid' || order.status === 'cancelled';

export function hasPreparationsToServe(order: Order) {
  return (
    order.status === 'ready' ||
    (['new', 'preparing'].includes(order.status) &&
      (order.production?.ready ?? 0) > 0)
  );
}
