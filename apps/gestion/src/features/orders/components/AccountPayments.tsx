'use client';
import { Notice } from '@/components/ui/Feedback';

import { useEffect, useId, useState } from 'react';
import { manager } from '@/config/navigation';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { ApiError } from '@/lib/api-client';
import { dateTime, errorMessage, money } from '@/lib/format';
import { parseCents, type Accounts } from '../accounts';

type Payload = {
  clientRequestId: string;
  reason: string;
  expectedRevision?: number;
  expectedOrdersToken?: string;
  parts?: { method: string; amountCents: number }[];
  amountCents?: number;
};
type Operation = {
  kind: 'pay' | 'refund';
  id: string;
  label: string;
  max: number;
  payload?: Payload;
};
type Receipt = { requestId: string; entryIds: string[]; paymentMode: string };
const methods = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
};

function restore(key: string): Operation | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null');
    return value &&
      ['pay', 'refund'].includes(value.kind) &&
      /^[a-zA-Z0-9-]{1,40}$/.test(value.id) &&
      typeof value.label === 'string' &&
      typeof value.payload?.clientRequestId === 'string'
      ? value
      : null;
  } catch {
    return null;
  }
}

export function AccountPayments({
  c,
  data,
  disabled,
  reload,
  onPending,
}: {
  c: Workspace;
  data: Accounts;
  disabled: boolean;
  reload: () => void;
  onPending: (value: boolean) => void;
}) {
  const storageKey =
    'rp-payment/' + c.rid + '/' + c.session!.user.id + '/' + data.visitId;
  const [operation, setOperation] = useState<Operation | null>(() =>
    restore(storageKey),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reasonId = useId();
  const pending = !!operation?.payload;
  const open = !!operation;
  useEffect(() => {
    onPending(open || busy);
    return () => onPending(false);
  }, [onPending, open, busy]);
  const forget = () => {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {}
  };
  const confirmed = (receipt: Receipt, op: Operation) => {
    if (
      receipt.requestId !== op.payload?.clientRequestId ||
      !Array.isArray(receipt.entryIds) ||
      receipt.paymentMode !== 'demo'
    )
      throw new Error('No se pudo confirmar el registro.');
    forget();
    setOperation(null);
    setError('');
    c.setToast(
      op.kind === 'pay' ? 'Abono registrado' : 'Devolución registrada',
    );
    c.refresh();
    reload();
  };
  const path = (op: Operation) =>
    c.base +
    '/floor-visits/' +
    data.visitId +
    (op.kind === 'pay'
      ? '/accounts/' + encodeURIComponent(op.id) + '/payments'
      : '/payments/' + encodeURIComponent(op.id) + '/refund');
  const send = async (op: Operation) => {
    setBusy(true);
    setError('');
    try {
      const receipt = await c.api.request<Receipt>(path(op), {
        method: 'POST',
        body: JSON.stringify(op.payload),
        signal: AbortSignal.timeout(10000),
      });
      confirmed(receipt, op);
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        forget();
        setOperation({ ...op, payload: undefined });
        setError(errorMessage(err));
      } else {
        try {
          const receipt = await c.api.request<Receipt>(
            c.base + '/account-requests/' + op.payload!.clientRequestId,
            { signal: AbortSignal.timeout(10000) },
          );
          confirmed(receipt, op);
        } catch {
          setError(
            'Envío sin confirmar. Conservamos el identificador; consulta el resultado o reintenta el mismo envío antes de registrar otro.',
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="account-payments" aria-label="Abonos y devoluciones">
      <h3>Abonos y pagos mixtos</h3>
      <p>Los cargos y reembolsos bancarios se gestionan fuera de Zomak.</p>
      <p>
        Abonos netos: {money(data.paidCents)} · saldo pendiente:{' '}
        {money(data.balanceCents)}
      </p>
      {data.legacySettlement && (
        <p>
          Cobro anterior sin movimientos desglosados. Sus devoluciones requieren
          revisión fuera de este registro.
        </p>
      )}
      {error && (
        <Notice tone="error" title="Revisa el movimiento de la cuenta">
          {error}
        </Notice>
      )}
      {operation ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (operation.payload) {
              void send(operation);
              return;
            }
            const form = new FormData(event.currentTarget);
            const reason = String(form.get('reason') || '').trim();
            let payload: Payload;
            if (operation.kind === 'pay') {
              const parts = Object.keys(methods).map((method) => ({
                method,
                amountCents: parseCents(String(form.get(method) || '0')),
              }));
              if (
                parts.some((part) => part.amountCents === null) ||
                !parts.some((part) => (part.amountCents ?? 0) > 0)
              ) {
                setError('Indica importes en pesos con hasta dos decimales.');
                return;
              }
              payload = {
                clientRequestId: crypto.randomUUID(),
                expectedRevision: data.revision,
                expectedOrdersToken: data.ordersToken,
                reason,
                parts: parts.filter(
                  (part) => part.amountCents! > 0,
                ) as Payload['parts'],
              };
            } else {
              const amountCents = parseCents(String(form.get('amount') || ''));
              if (amountCents === null || amountCents <= 0) {
                setError('Indica un importe positivo con hasta dos decimales.');
                return;
              }
              payload = {
                clientRequestId: crypto.randomUUID(),
                amountCents,
                reason,
              };
            }
            const next = { ...operation, payload };
            setOperation(next);
            try {
              sessionStorage.setItem(storageKey, JSON.stringify(next));
            } catch {}
            void send(next);
          }}
        >
          <h4>
            {operation.kind === 'pay' ? 'Abonar a ' : 'Devolver abono de '}
            {operation.label}
          </h4>
          <p>Importe máximo consultado: {money(operation.max)}</p>
          {pending && (
            <p role="status">
              Envío pendiente: {operation.payload!.clientRequestId}. Los
              importes quedan protegidos hasta confirmar su resultado.
            </p>
          )}
          <fieldset disabled={busy || pending || c.offline}>
            <legend>
              {operation.kind === 'pay'
                ? 'Métodos del abono (pesos)'
                : 'Devolución autorizada (pesos)'}
            </legend>
            {operation.kind === 'pay' ? (
              Object.entries(methods).map(([method, label]) => (
                <label key={method}>
                  {label} (pesos)
                  <input
                    name={method}
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={
                      operation.payload?.parts?.find(
                        (part) => part.method === method,
                      )?.amountCents
                        ? operation.payload.parts.find(
                            (part) => part.method === method,
                          )!.amountCents / 100
                        : ''
                    }
                  />
                </label>
              ))
            ) : (
              <label>
                Importe a devolver (pesos)
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={operation.max / 100}
                  required
                  defaultValue={
                    operation.payload?.amountCents
                      ? operation.payload.amountCents / 100
                      : ''
                  }
                />
              </label>
            )}
            <label htmlFor={reasonId}>Motivo del movimiento</label>
            <textarea
              id={reasonId}
              name="reason"
              minLength={1}
              maxLength={500}
              required
              defaultValue={operation.payload?.reason || ''}
            />
          </fieldset>
          <div className="actions">
            <button
              type="submit"
              className={
                operation.kind === 'pay' ? 'action-success' : 'action-danger'
              }
              disabled={busy || c.offline}
            >
              {pending
                ? 'Reintentar mismo envío'
                : operation.kind === 'pay'
                  ? 'Registrar abono'
                  : 'Registrar devolución'}
            </button>
            {pending && (
              <button
                type="button"
                disabled={busy || c.offline}
                onClick={() => {
                  setBusy(true);
                  setError('');
                  void c.api
                    .request<Receipt>(
                      c.base +
                        '/account-requests/' +
                        operation.payload!.clientRequestId,
                      { signal: AbortSignal.timeout(10000) },
                    )
                    .then((receipt) => confirmed(receipt, operation))
                    .catch(() =>
                      setError(
                        'Todavía no hay confirmación disponible. Reintenta el mismo envío.',
                      ),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                Consultar resultado
              </button>
            )}
            <button
              type="button"
              disabled={busy || pending}
              className="secondary"
              onClick={() => {
                setOperation(null);
                setError('');
              }}
            >
              Cerrar operación
            </button>
          </div>
        </form>
      ) : (
        <>
          {!data.closed &&
            data.complete &&
            data.accounts.map((account) => (
              <div className="list-row" key={account.id}>
                <span>
                  {account.label} · saldo {money(account.balanceCents ?? 0)}
                </span>
                <button
                  type="button"
                  className="action-success"
                  disabled={disabled || (account.balanceCents ?? 0) <= 0}
                  onClick={() => {
                    setError('');
                    setOperation({
                      kind: 'pay',
                      id: account.id,
                      label: account.label,
                      max: account.balanceCents ?? 0,
                    });
                  }}
                >
                  Abonar a {account.label}
                </button>
              </div>
            ))}
          {!data.closed && data.balanceCents === 0 && (
            <button
              type="button"
              className="action-success"
              disabled={
                disabled || data.lines.some((line) => line.status !== 'served')
              }
              onClick={() => {
                setBusy(true);
                setError('');
                void c
                  .mutate('/tables/' + data.tableId + '/checkout')
                  .then(() => {
                    c.setToast('Cobro y cierre registrados');
                    reload();
                  })
                  .catch((err) => setError(errorMessage(err)))
                  .finally(() => setBusy(false));
              }}
            >
              Cerrar visita con saldo liquidado
            </button>
          )}
        </>
      )}
      <h4>Movimientos registrados</h4>
      <ol>
        {data.payments.map((entry) => (
          <li key={entry.id}>
            <strong>
              {entry.amountCents < 0 ? 'Devolución' : 'Abono'} ·{' '}
              {entry.accountLabel} · {money(entry.amountCents)}
            </strong>
            <p>
              {methods[entry.method]} · {entry.actorName} ·{' '}
              {dateTime(entry.createdAt)} · {entry.reason}
            </p>
            <small>
              Referencia: {entry.id}
              {entry.refundedPaymentId
                ? ' · abono original: ' + entry.refundedPaymentId
                : ''}
            </small>
            {manager(c.session!.user.role) && entry.refundableCents > 0 && (
              <button
                type="button"
                className="action-danger"
                disabled={disabled || !!operation}
                onClick={() => {
                  setError('');
                  setOperation({
                    kind: 'refund',
                    id: entry.id,
                    label: entry.accountLabel,
                    max: entry.refundableCents,
                  });
                }}
              >
                Devolver abono {entry.id}
              </button>
            )}
          </li>
        ))}
      </ol>
      {!data.payments.length && <p>Sin abonos registrados en este libro.</p>}
    </section>
  );
}
