import type { OrderItem } from '@/types/domain';

export interface Account {
  id: string;
  label: string;
  lines: { itemId: string; quantity: number }[];
  totalCents?: number;
}
export interface Accounts {
  visitId: string;
  tableId: string;
  tableLabel: string;
  revision: number;
  ordersToken: string;
  orders: { id: string; revision: number }[];
  closed: boolean;
  complete: boolean;
  totalCents: number;
  lines: (OrderItem & { orderId: string; status: string })[];
  accounts: Account[];
  events: {
    id: string;
    kind: string;
    actorName: string;
    reason: string;
    occurredAt: string;
  }[];
}

export function accountTotal(account: Account, lines: Accounts['lines']) {
  return account.lines.reduce(
    (sum, entry) =>
      sum +
      (lines.find((line) => line.id === entry.itemId)?.priceCents ?? 0) *
        entry.quantity,
    0,
  );
}

export function accountsError(draft: Account[], lines: Accounts['lines']) {
  if (!draft.length || draft.some((account) => !account.label.trim()))
    return 'Indica el nombre de cada cuenta.';
  for (const line of lines) {
    let assigned = 0;
    for (const account of draft) {
      const qty =
        account.lines.find((entry) => entry.itemId === line.id)?.quantity ?? 0;
      if (!Number.isSafeInteger(qty) || qty < 0)
        return 'Usa cantidades enteras de cero o más.';
      assigned += qty;
    }
    if (assigned !== line.quantity)
      return (
        line.name + ': reparte exactamente ' + line.quantity + ' unidades.'
      );
  }
  return '';
}
