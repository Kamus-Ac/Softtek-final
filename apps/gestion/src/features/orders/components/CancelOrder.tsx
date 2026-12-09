'use client';

import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Modal } from '@/components/ui/Modal';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { errorMessage } from '@/lib/format';
import type { Order } from '@/types/domain';

export function CancelOrder({ c, order }: { c: Workspace; order: Order }) {
  const [snapshot, setSnapshot] = useState<Order | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const reasonId = useId();
  const close = () => {
    if (busy) return;
    flushSync(() => setSnapshot(null));
    opener.current?.focus();
  };
  return (
    <>
      <button
        ref={opener}
        className="action-danger"
        disabled={c.busy || c.offline}
        onClick={() => {
          setSnapshot(order);
          setReason('');
          setError('');
        }}
      >
        Cancelar pedido
      </button>
      {snapshot && (
        <Modal
          title="Cancelar pedido"
          close={close}
          className="accounts-dialog"
        >
          <p>
            {snapshot.tableLabel} · pedido {snapshot.id} · revisión{' '}
            {snapshot.revision ?? 0}
          </p>
          <p>
            Se cancelará el pedido completo. Si tiene abonos netos, gerencia
            debe devolverlos antes.
          </p>
          {error && <p role="alert">{error}</p>}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setBusy(true);
              setError('');
              void c
                .mutate('/orders/' + snapshot.id, 'PATCH', {
                  status: 'cancelled',
                  expectedRevision: snapshot.revision ?? 0,
                  reason: reason.trim(),
                })
                .then(() => {
                  flushSync(() => setSnapshot(null));
                  document.getElementById('entity-' + snapshot.id)?.focus();
                  c.setToast('Pedido cancelado con motivo registrado');
                })
                .catch((err) => {
                  c.refresh();
                  setError(errorMessage(err));
                })
                .finally(() => setBusy(false));
            }}
          >
            <label htmlFor={reasonId}>Motivo de cancelación</label>
            <textarea
              id={reasonId}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              minLength={1}
              maxLength={500}
              disabled={busy || c.offline}
            />
            <div className="actions">
              <button
                type="submit"
                className="action-danger"
                disabled={busy || c.offline || !reason.trim()}
              >
                Confirmar cancelación
              </button>
              <button
                type="button"
                disabled={busy}
                className="secondary"
                onClick={close}
              >
                Cerrar cancelación
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
