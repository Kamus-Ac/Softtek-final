'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { manager, service } from '@/config/navigation';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { dateTime, errorMessage, money } from '@/lib/format';
import { AccountPayments } from './AccountPayments';
import { AccountAuditDetails } from './AccountAuditDetails';
import type { Order, Table } from '@/types/domain';
import {
  accountTotal,
  accountsError,
  type Account,
  type Accounts,
} from '../accounts';

export function OrderAccounts({ c, order }: { c: Workspace; order: Order }) {
  const [mode, setMode] = useState<'accounts' | 'transfer' | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const close = () => {
    setMode(null);
    requestAnimationFrame(() => opener.current?.focus());
  };
  if (!service(c.session!.user.role)) return null;
  return (
    <>
      <div className="actions account-actions">
        {order.visitId && (
          <button
            className="secondary"
            disabled={c.busy || c.offline}
            onClick={(event) => {
              opener.current = event.currentTarget;
              setMode('accounts');
            }}
          >
            Organizar cuentas
          </button>
        )}
        {manager(c.session!.user.role) &&
          !['paid', 'cancelled'].includes(order.status) && (
            <button
              className="secondary"
              disabled={c.busy || c.offline}
              onClick={(event) => {
                opener.current = event.currentTarget;
                setMode('transfer');
              }}
            >
              Trasladar pedido
            </button>
          )}
      </div>
      {mode === 'accounts' && (
        <AccountEditor
          key={c.base + '/' + order.visitId}
          c={c}
          visitId={order.visitId!}
          close={close}
        />
      )}
      {mode === 'transfer' && (
        <TransferEditor
          key={c.base + '/' + order.id}
          c={c}
          order={order}
          close={close}
        />
      )}
    </>
  );
}

function AccountEditor({
  c,
  visitId,
  close,
}: {
  c: Workspace;
  visitId: string;
  close: () => void;
}) {
  const [data, setData] = useState<Accounts | null>(null);
  const [draft, setDraft] = useState<Account[]>([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [financialBusy, setFinancialBusy] = useState(false);
  const reasonId = useId();
  const path = c.base + '/floor-visits/' + visitId + '/accounts';
  const api = c.api;
  useEffect(() => {
    const controller = new AbortController();
    void api
      .request<Accounts>(path, {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      })
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setDraft(result.accounts);
          setError('');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      });
    return () => controller.abort();
  }, [api, path, reload]);
  const disabled =
    busy ||
    financialBusy ||
    c.offline ||
    !data ||
    data.closed ||
    !data.complete ||
    data.paidCents > 0;
  const dirty =
    !!data &&
    JSON.stringify(
      draft.map(({ id, label, lines }) => ({ id, label, lines })),
    ) !==
      JSON.stringify(
        data.accounts.map(({ id, label, lines }) => ({ id, label, lines })),
      );
  const changeQuantity = (index: number, itemId: string, quantity: number) =>
    setDraft((current) =>
      current.map((account, i) =>
        i !== index
          ? account
          : {
              ...account,
              lines: [
                ...account.lines.filter((entry) => entry.itemId !== itemId),
                ...(quantity === 0 ? [] : [{ itemId, quantity }]),
              ],
            },
      ),
    );
  const save = async () => {
    if (!data) return;
    const invalid = accountsError(draft, data.lines);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await c.mutate<Accounts>(path, 'PUT', {
        expectedRevision: data.revision,
        expectedOrdersToken: data.ordersToken,
        reason,
        accounts: draft.map(({ id, label, lines }) => ({ id, label, lines })),
      });
      setData(result);
      setDraft(result.accounts);
      setReason('');
      c.setToast('Organización de cuentas guardada');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Organizar cuentas"
      close={() => {
        if (!busy && !financialBusy) close();
      }}
      className="accounts-dialog"
    >
      {!data && !error && (
        <LoadingState
          title="Consultando las cuentas del pedido"
          description="Estamos recuperando los importes y las cantidades antes de reorganizar la cuenta."
          shape="list"
        />
      )}
      {error && (
        <Notice
          tone="error"
          title="No se pudo completar la gestión de la cuenta"
        >
          {error}
        </Notice>
      )}
      {data && (
        <>
          <p>
            {data.tableLabel} · visita {data.visitId} · revisión {data.revision}
          </p>
          <p>
            Total vendido: {money(data.totalCents)}. Repartir cuentas conserva
            los pedidos de Cocina. Los nuevos platillos se agregan a la primera
            cuenta; consulta de nuevo si cambian los pedidos.
          </p>
          {!data.complete && (
            <p role="note">
              Hay pedidos anteriores sin desglose; esta cuenta requiere revisión
              y no puede dividirse.
            </p>
          )}
          {data.closed && <p role="note">Visita cerrada · solo consulta.</p>}
          {!data.closed && data.paidCents > 0 && (
            <p role="note">
              La distribución queda protegida mientras haya abonos netos.
              Gerencia puede devolverlos antes de reorganizar, trasladar o
              cancelar.
            </p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={!!disabled}>
              <legend>Cuentas de la visita</legend>
              {draft.map((account, index) => (
                <label key={account.id}>
                  Nombre de cuenta {index + 1}
                  <input
                    value={account.label}
                    maxLength={80}
                    required
                    onChange={(event) =>
                      setDraft((current) =>
                        current.map((entry, i) =>
                          i === index
                            ? { ...entry, label: event.target.value }
                            : entry,
                        ),
                      )
                    }
                  />
                </label>
              ))}
              <div className="actions">
                <button
                  type="button"
                  disabled={draft.length >= 20}
                  onClick={() =>
                    setDraft((current) => [
                      ...current,
                      {
                        id: crypto.randomUUID(),
                        label: 'Cuenta ' + (current.length + 1),
                        lines: [],
                      },
                    ])
                  }
                >
                  Añadir cuenta
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraft([
                      {
                        id: 'main',
                        label: 'Cuenta principal',
                        lines: data.lines.map((line) => ({
                          itemId: line.id,
                          quantity: line.quantity,
                        })),
                      },
                    ])
                  }
                >
                  Unir en una cuenta
                </button>
              </div>
              {data.lines.map((line) => (
                <fieldset className="account-line" key={line.id}>
                  <legend>
                    {line.name} · {line.quantity} unidades ·{' '}
                    {money(line.priceCents)} por unidad
                  </legend>
                  {!!line.choices.length && (
                    <p>
                      {line.choices.map((choice) => choice.name).join(' · ')}
                    </p>
                  )}
                  {!!line.notes && <p>Nota: {line.notes}</p>}
                  <div className="account-quantity-grid">
                    {draft.map((account, index) => (
                      <label key={account.id}>
                        {account.label}
                        <input
                          aria-label={
                            'Unidades ' + line.id + ' en cuenta ' + (index + 1)
                          }
                          type="number"
                          min="0"
                          max={line.quantity}
                          step="1"
                          value={
                            account.lines.find(
                              (entry) => entry.itemId === line.id,
                            )?.quantity ?? 0
                          }
                          onChange={(event) =>
                            changeQuantity(
                              index,
                              line.id,
                              Number(event.target.value),
                            )
                          }
                        />
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <ul>
                {draft.map((account) => (
                  <li key={account.id}>
                    {account.label}: {money(accountTotal(account, data.lines))}
                  </li>
                ))}
              </ul>
              <label htmlFor={reasonId}>Motivo de organización</label>
              <textarea
                id={reasonId}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                minLength={1}
                maxLength={500}
              />
              <button
                type="submit"
                disabled={!!accountsError(draft, data.lines) || !reason.trim()}
              >
                Guardar cuentas
              </button>
            </fieldset>
          </form>
          <AccountPayments
            c={c}
            data={data}
            disabled={busy || c.offline || dirty}
            onPending={setFinancialBusy}
            reload={() => {
              setData(null);
              setDraft([]);
              setReason('');
              setError('');
              setReload((value) => value + 1);
            }}
          />
          <details>
            <summary>Historial de la cuenta</summary>
            <ol>
              {data.events.map((event) => (
                <li key={event.id}>
                  {{
                    'order-transferred': 'Traslado de pedido',
                    'accounts-saved': 'Organización de cuentas',
                    'payment-recorded': 'Abono registrado',
                    'payment-refunded': 'Devolución registrada',
                  }[event.kind] || event.kind}{' '}
                  · {event.actorName} · {dateTime(event.occurredAt)} ·{' '}
                  {event.reason}
                  <AccountAuditDetails event={event} />
                </li>
              ))}
            </ol>
            {!data.events.length && <p>Sin cambios registrados.</p>}
          </details>
        </>
      )}
      <div className="dialog-actions">
        <button
          type="button"
          className="secondary"
          disabled={busy || financialBusy || c.offline}
          onClick={() => {
            setData(null);
            setDraft([]);
            setReason('');
            setError('');
            setReload((value) => value + 1);
          }}
        >
          Descartar borrador y consultar
        </button>
        <button type="button" disabled={busy || financialBusy} onClick={close}>
          Cerrar cuentas
        </button>
      </div>
    </Modal>
  );
}

function TransferEditor({
  c,
  order,
  close,
}: {
  c: Workspace;
  order: Order;
  close: () => void;
}) {
  const [tables, setTables] = useState<Table[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [snapshot] = useState(order);
  const destinationId = useId();
  const base = c.base,
    api = c.api;
  useEffect(() => {
    const controller = new AbortController();
    void api
      .request<Table[]>(base + '/tables', {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      })
      .then((result) => {
        if (!controller.signal.aborted)
          setTables(
            result.filter(
              (table) =>
                table.id !== snapshot.tableId &&
                (!table.availability || table.availability === 'ready'),
            ),
          );
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      });
    return () => controller.abort();
  }, [api, base, snapshot.tableId]);
  return (
    <Modal title="Trasladar pedido" close={close} className="accounts-dialog">
      <p>
        Pedido {snapshot.id} · {snapshot.tableLabel} · revisión{' '}
        {snapshot.revision ?? 0}
      </p>
      <p>
        Se mueve el pedido completo conservando sus líneas y precios. La visita
        de origen sigue abierta y el conteo de comensales se revisa en Mesas.
      </p>
      {error && (
        <Notice
          tone="error"
          title="No se pudo completar el traslado del pedido"
        >
          {error}
        </Notice>
      )}
      {!tables && !error && (
        <LoadingState
          title="Consultando mesas de destino"
          description="Se mostrarán las mesas que pueden recibir este pedido."
          shape="list"
        />
      )}
      {tables && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            setBusy(true);
            setError('');
            void c
              .mutate('/orders/' + snapshot.id + '/transfer', 'POST', {
                expectedRevision: snapshot.revision ?? 0,
                destinationTableId: input.get('destination'),
                reason: input.get('reason'),
              })
              .then(() => {
                c.setToast('Pedido trasladado');
                close();
              })
              .catch((err) => setError(errorMessage(err)))
              .finally(() => setBusy(false));
          }}
        >
          <label htmlFor={destinationId}>Mesa de destino</label>
          <select
            id={destinationId}
            name="destination"
            required
            disabled={busy || c.offline}
          >
            <option value="">Selecciona una mesa</option>
            {tables.map((table) => (
              <option key={table.id} value={table.id}>
                {table.label}
              </option>
            ))}
          </select>
          {!tables.length && (
            <p>No hay otra mesa disponible para el traslado.</p>
          )}
          <label>
            Motivo del traslado
            <textarea
              name="reason"
              required
              minLength={1}
              maxLength={500}
              disabled={busy || c.offline}
            />
          </label>
          <button type="submit" disabled={busy || c.offline || !tables.length}>
            Confirmar traslado
          </button>
        </form>
      )}
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={close}
      >
        Cerrar traslado
      </button>
    </Modal>
  );
}
