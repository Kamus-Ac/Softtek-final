'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Modal } from '@/components/ui/Modal';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { labels, service } from '@/config/navigation';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { dateTime, errorMessage, money } from '@/lib/format';
import type { Order } from '@/types/domain';
import type { Accounts } from '../accounts';
import {
  orderDocument,
  type DocumentKind,
  type OrderDocument,
} from '../documents';

const titles: Record<DocumentKind, string> = {
  command: 'Comanda',
  bill: 'Precuenta',
  receipt: 'Comprobante',
};
type Preview = {
  scope: string;
  kind: DocumentKind;
  document?: OrderDocument;
  at?: string;
  error?: string;
  attempts: number;
};

export function OrderDocuments({ c, order }: { c: Workspace; order: Order }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const pending = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const scope = c.base + '/' + c.session!.user.id;
  const visible = preview?.scope === scope ? preview : null;
  useEffect(() => () => pending.current?.abort(), [scope]);

  const close = () => {
    pending.current?.abort();
    flushSync(() => setPreview(null));
    opener.current?.focus();
  };
  const open = async (kind: DocumentKind) => {
    opener.current = document.activeElement as HTMLElement;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setPreview({ scope, kind, attempts: 0 });
    try {
      const orders = await c.api.request<Order[]>(c.base + '/orders', {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      });
      if (controller.signal.aborted) return;
      const snapshot = orderDocument(kind, order.id, orders);
      if (kind === 'bill' && snapshot.orders[0].visitId) {
        const accounts = await c.api.request<Accounts>(
          c.base + '/floor-visits/' + snapshot.orders[0].visitId + '/accounts',
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        if (controller.signal.aborted) return;
        if (
          accounts.totalCents !== snapshot.totalCents ||
          accounts.orders.length !== snapshot.orders.length ||
          snapshot.orders.some(
            (saved) =>
              !accounts.orders.some(
                (current) =>
                  current.id === saved.id &&
                  current.revision === (saved.revision ?? 0),
              ),
          )
        )
          throw new Error(
            'La cuenta cambió durante la consulta. Abre de nuevo el documento.',
          );
        if (accounts.complete) {
          snapshot.accounts = accounts;
          snapshot.id += '/accounts:r' + accounts.revision;
        }
      }
      let attempts = 0;
      try {
        attempts =
          Number(
            sessionStorage.getItem('rp-print/' + scope + '/' + snapshot.id),
          ) || 0;
      } catch {}
      setPreview({
        scope,
        kind,
        document: snapshot,
        at: new Date().toISOString(),
        attempts,
      });
    } catch (error) {
      if (!controller.signal.aborted)
        setPreview({ scope, kind, attempts: 0, error: errorMessage(error) });
    }
  };
  const print = () => {
    if (!visible?.document) return;
    const next = { ...visible, attempts: visible.attempts + 1 };
    try {
      sessionStorage.setItem(
        'rp-print/' + scope + '/' + visible.document.id,
        String(next.attempts),
      );
    } catch {}
    flushSync(() => setPreview(next));
    window.print();
  };
  return (
    <>
      <div className="actions order-document-actions">
        <button
          className="secondary"
          disabled={c.offline || c.busy || c.loading}
          onClick={() => void open('command')}
        >
          Comanda
        </button>
        {service(c.session!.user.role) &&
          !['paid', 'cancelled'].includes(order.status) && (
            <button
              className="secondary"
              disabled={c.offline || c.busy || c.loading}
              onClick={() => void open('bill')}
            >
              Precuenta de mesa
            </button>
          )}
        {service(c.session!.user.role) && order.status === 'paid' && (
          <button
            className="secondary"
            disabled={c.offline || c.busy || c.loading}
            onClick={() => void open('receipt')}
          >
            Comprobante
          </button>
        )}
      </div>
      {visible &&
        createPortal(
          <div className="order-document-root">
            <Modal
              title={titles[visible.kind]}
              close={close}
              className="order-document-dialog"
            >
              {!visible.document && !visible.error && (
                <LoadingState
                  title={'Preparando ' + titles[visible.kind].toLowerCase()}
                  description="Estamos consultando los datos registrados para generar la vista de impresión."
                  shape="list"
                />
              )}
              {visible.error && (
                <Notice
                  tone="error"
                  title={
                    'No se pudo preparar el documento · ' + titles[visible.kind]
                  }
                >
                  {visible.error}
                </Notice>
              )}
              {visible.document && (
                <section
                  className="order-document-paper"
                  aria-label="Documento para impresión"
                >
                  <p className="document-copy">
                    {visible.attempts > 1 ? 'REIMPRESIÓN · ' : ''}COPIA DEL
                    REGISTRO OPERATIVO
                  </p>
                  <h3>{c.restaurant!.name}</h3>
                  <p>
                    {visible.document.orders[0].tableLabel} ·{' '}
                    {titles[visible.kind]}
                  </p>
                  <p className="document-id">
                    Referencia: {visible.document.id}
                  </p>
                  <p>Consultado: {dateTime(visible.at!)} · horas CDMX</p>
                  {visible.kind === 'bill' && (
                    <p>
                      Cuenta pendiente de cobro. Incluye pedidos de la misma
                      visita; excluye pagados y cancelados.
                    </p>
                  )}
                  {visible.kind === 'receipt' && (
                    <p>
                      Registro interno de pago. Documento sin valor fiscal.
                      Consulta abonos y devoluciones de la visita en Organizar
                      cuentas.
                    </p>
                  )}
                  {visible.document.orders.some((saved) => !saved.visitId) && (
                    <p>
                      Pedido anterior sin visita identificada. Revisa las
                      referencias antes de cobrar.
                    </p>
                  )}
                  {visible.document.accounts &&
                    visible.document.accounts.accounts.map((account) => (
                      <section className="document-order" key={account.id}>
                        <h4>{account.label}</h4>
                        <ul>
                          {account.lines.map((entry) => {
                            const line = visible.document!.accounts!.lines.find(
                              (item) => item.id === entry.itemId,
                            )!;
                            return (
                              <li key={entry.itemId}>
                                <strong>
                                  {entry.quantity} × {line.name}
                                </strong>
                                {!!line.choices.length && (
                                  <span>
                                    {line.choices
                                      .map((choice) => choice.name)
                                      .join(' · ')}
                                  </span>
                                )}
                                {!!line.notes && (
                                  <span>Nota: {line.notes}</span>
                                )}
                                <span>
                                  {money(line.priceCents)} por unidad ·{' '}
                                  {money(entry.quantity * line.priceCents)}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                        <p>
                          Importe de cuenta: {money(account.totalCents ?? 0)}
                        </p>
                      </section>
                    ))}
                  {!visible.document.accounts &&
                    visible.document.orders.map((saved) => (
                      <section key={saved.id} className="document-order">
                        <h4>Pedido {saved.id}</h4>
                        <p>
                          Revisión {saved.revision ?? 0} ·{' '}
                          {labels[saved.status] || saved.status} ·{' '}
                          {dateTime(saved.createdAt)}
                        </p>
                        {saved.status === 'cancelled' && (
                          <p className="document-warning">
                            CANCELADO · no preparar
                          </p>
                        )}
                        {saved.items?.length ? (
                          <ul>
                            {saved.items.map((line) => (
                              <li key={line.id}>
                                <strong>
                                  {line.quantity} × {line.name}
                                </strong>
                                {!!line.choices.length && (
                                  <span>
                                    {line.choices
                                      .map((choice) => choice.name)
                                      .join(' · ')}
                                  </span>
                                )}
                                {!!line.notes && (
                                  <span>Nota: {line.notes}</span>
                                )}
                                {visible.kind !== 'command' && (
                                  <span>
                                    {money(line.priceCents)} por unidad ·{' '}
                                    {money(line.quantity * line.priceCents)}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p>
                            {saved.item} · Sin desglose de líneas disponible.
                          </p>
                        )}
                        {!!saved.notes && (
                          <p>Notas del pedido: {saved.notes}</p>
                        )}
                        {visible.kind !== 'command' && (
                          <p>Importe del pedido: {money(saved.totalCents)}</p>
                        )}
                      </section>
                    ))}
                  {visible.kind !== 'command' && (
                    <p className="document-total">
                      Total registrado: {money(visible.document.totalCents)}
                    </p>
                  )}
                  <p>
                    Imprimir o guardar PDF no envía pedidos a cocina ni registra
                    un cobro.
                  </p>
                </section>
              )}
              <div className="dialog-actions document-controls">
                {visible.document && (
                  <button type="button" disabled={c.offline} onClick={print}>
                    Imprimir / Guardar PDF
                  </button>
                )}
                {visible.error && (
                  <button
                    type="button"
                    disabled={c.offline}
                    onClick={() => void open(visible.kind)}
                  >
                    Reintentar consulta
                  </button>
                )}
                <button type="button" className="secondary" onClick={close}>
                  Cerrar documento
                </button>
                <p>
                  La vista conserva la revisión consultada. Abre de nuevo para
                  obtener cambios. La marca de reimpresión corresponde a
                  intentos en esta pestaña; no confirma una impresión física.
                </p>
              </div>
            </Modal>
          </div>,
          document.body,
        )}
    </>
  );
}
