'use client';

import { useEffect, useState } from 'react';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order } from '@/types/domain';
import { dateTime, errorMessage, money } from '@/lib/format';
import type { Accounts } from '../accounts';

type Balance = {
  gross: number;
  paid: number;
  remaining: number;
  at: string;
  orderId?: string;
  hasLedger: boolean;
};

export function TableBalance({
  c,
  tableId,
  onReady,
}: {
  c: Workspace;
  tableId: string;
  onReady: (value: boolean) => void;
}) {
  const [data, setData] = useState<Balance | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const api = c.api,
    base = c.base,
    offline = c.offline,
    revision = c.revision;
  useEffect(() => {
    let active = true;
    let pending: AbortController | null = null;
    onReady(false);
    const load = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const signal = AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]);
        const orders = (
          await api.request<Order[]>(base + '/orders', { signal })
        ).filter(
          (order) =>
            order.tableId === tableId &&
            !['paid', 'cancelled'].includes(order.status),
        );
        const visits = [
          ...new Set(
            orders.flatMap((order) => (order.visitId ? [order.visitId] : [])),
          ),
        ];
        const accounts = await Promise.all(
          visits.map((vid) =>
            api.request<Accounts>(base + '/floor-visits/' + vid + '/accounts', {
              signal,
            }),
          ),
        );
        if (!active || controller.signal.aborted) return;
        const legacy = orders
          .filter((order) => !order.visitId)
          .reduce((sum, order) => sum + order.totalCents, 0);
        const summary = {
          gross:
            legacy + accounts.reduce((sum, view) => sum + view.totalCents, 0),
          paid: accounts.reduce((sum, view) => sum + view.paidCents, 0),
          remaining:
            legacy + accounts.reduce((sum, view) => sum + view.balanceCents, 0),
          hasLedger: accounts.some((view) => view.payments.length > 0),
          orderId: orders[0]?.id,
          at: new Date().toISOString(),
        };
        setData(summary);
        setError('');
        onReady(
          orders.every((order) => order.status === 'served') &&
            (!summary.hasLedger || summary.remaining === 0),
        );
      } catch (err) {
        if (active && !controller.signal.aborted) {
          setError(errorMessage(err));
          onReady(false);
        }
      }
    };
    if (!offline) void load();
    const timer = setInterval(() => {
      if (!offline) void load();
    }, 15000);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
      onReady(false);
    };
  }, [api, base, tableId, offline, revision, retry, onReady]);
  return (
    <section aria-label="Saldo de la mesa">
      {!data && !error && !offline && (
        <LoadingState
          title="Consultando el saldo de la mesa"
          description="Estamos verificando el consumo y los abonos registrados."
          shape="list"
        />
      )}
      {error && (
        <Notice tone="error" title="No se pudo actualizar el saldo">
          {error} Comprueba el saldo antes de cerrar la cuenta.
        </Notice>
      )}
      {offline && (
        <p role="note">Sin conexión: el saldo no está actualizado.</p>
      )}
      {data && (
        <>
          <p>
            Total de pedidos: {money(data.gross)} · abonos netos:{' '}
            {money(data.paid)}
          </p>
          <p>Total pendiente: {money(data.remaining)}</p>
          <small>Consultado: {dateTime(data.at)} · horas CDMX</small>
          {data.hasLedger && data.remaining > 0 && (
            <p>Completa el saldo en Cuentas antes de liberar la mesa.</p>
          )}
          {data.orderId && (
            <button
              type="button"
              className="secondary"
              onClick={() => c.navigate('orders', data.orderId)}
            >
              Abrir pedidos y cuentas
            </button>
          )}
        </>
      )}
      <button
        type="button"
        className="secondary"
        disabled={offline}
        onClick={() => {
          onReady(false);
          setRetry((value) => value + 1);
        }}
      >
        Actualizar saldo
      </button>
    </section>
  );
}
