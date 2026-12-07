import type { OrderItem } from '@/types/domain';

export interface Account {
  id: string;
  label: string;
  lines: { itemId: string; quantity: number }[];
  totalCents?: number;
  paidCents?: number;
  balanceCents?: number;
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
  paidCents: number;
  balanceCents: number;
  paymentMode: 'demo';
  legacySettlement: boolean;
  payments: {
    id: string;
    accountId: string;
    accountLabel: string;
    amountCents: number;
    method: 'cash' | 'card' | 'transfer';
    refundedPaymentId: string | null;
    refundableCents: number;
    actorName: string;
    reason: string;
    createdAt: string;
  }[];
  lines: (OrderItem & { orderId: string; status: string })[];
  accounts: Account[];
  events: {
    id: string;
    kind: string;
    actorName: string;
    reason: string;
    occurredAt: string;
    details?: {
      before?: Account[];
      after?: Account[];
      lines?: OrderItem[];
      orderId?: string;
      fromTableId?: string;
      fromTableLabel?: string;
      fromVisitId?: string;
      toTableId?: string;
      toTableLabel?: string;
      toVisitId?: string;
      totalCents?: number;
      amountCents?: number;
      entryIds?: string[];
      entryId?: string;
      originalEntryId?: string;
    };
  }[];
}

export function parseCents(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= 2147483647
    ? cents
    : null;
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
