'use client';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { Modal } from '@/components/ui/Modal';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Order, ProductionLine } from '@/types/domain';
import { errorMessage } from '@/lib/format';

export type ProductionActionKind =
  'prepare' | 'ready' | 'serve' | 'station' | 'recover';
type CorrectionSource = 'preparing' | 'ready' | 'served';
const titles = {
  prepare: 'Preparar unidades',
  ready: 'Marcar unidades listas',
  serve: 'Entregar unidades',
  station: 'Cambiar estación',
  recover: 'Corregir registro',
};
type Intent = {
  action: ProductionActionKind;
  line: ProductionLine;
  orderId: string;
  revision: number;
  base: string;
  tableLabel: string;
};
type Actions = {
  busy: boolean;
  open: (
    order: Order,
    action: ProductionActionKind,
    line: ProductionLine,
    button: HTMLButtonElement,
  ) => void;
};
const Context = createContext<Actions | null>(null);
export function useProductionActions() {
  const value = useContext(Context);
  if (!value) throw new Error('Falta ProductionProvider');
  return value;
}
const available = (
  action: ProductionActionKind,
  line: ProductionLine,
  fromStatus: CorrectionSource = 'preparing',
) =>
  action === 'recover'
    ? line[fromStatus]
    : action === 'prepare'
      ? line.pending
      : action === 'ready'
        ? line.preparing
        : action === 'serve'
          ? line.ready
          : 1;

export function ProductionProvider({
  c,
  children,
}: {
  c: Workspace;
  children: ReactNode;
}) {
  const [intent, setIntent] = useState<Intent | null>(null);
  const [quantity, setQuantity] = useState('1'),
    [reason, setReason] = useState(''),
    [station, setStation] = useState('');
  const [fromStatus, setFromStatus] = useState<CorrectionSource>('preparing');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null),
    id = useId();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const open: Actions['open'] = (order, action, line, button) => {
    opener.current = button;
    setIntent({
      action,
      line,
      orderId: order.id,
      revision: order.revision ?? 0,
      base: c.base,
      tableLabel: order.tableLabel,
    });
    const source: CorrectionSource =
      line.served > 0 ? 'served' : line.ready > 0 ? 'ready' : 'preparing';
    setFromStatus(source);
    setQuantity(String(Math.min(99, available(action, line, source))));
    setReason('');
    setStation(line.stationLabel || '');
    setError('');
  };
  const close = () => {
    if (busy) return;
    const oid = intent?.orderId;
    flushSync(() => setIntent(null));
    if (opener.current?.isConnected && !opener.current.disabled)
      opener.current.focus();
    else if (oid) document.getElementById('entity-' + oid)?.focus();
  };
  return (
    <Context.Provider value={{ open, busy }}>
      {children}
      {intent && (
        <Modal
          title={titles[intent.action]}
          className="accounts-dialog"
          close={close}
        >
          <p>
            {intent.tableLabel} · {intent.line.componentName} · revisión
            consultada {intent.revision}
          </p>
          {error && (
            <p role="alert">
              {error} Consulta el ticket para comprobar el resultado antes de
              repetir.
            </p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setBusy(true);
              setError('');
              void c.api
                .request<Order>(
                  intent.base +
                    '/orders/' +
                    intent.orderId +
                    '/production/' +
                    intent.line.itemId,
                  {
                    method: 'POST',
                    signal: AbortSignal.timeout(10000),
                    body: JSON.stringify({
                      expectedRevision: intent.revision,
                      componentId: intent.line.componentId,
                      action: intent.action,
                      fromStatus:
                        intent.action === 'recover' ? fromStatus : null,
                      quantity:
                        intent.action === 'station' ? 1 : Number(quantity),
                      stationLabel:
                        intent.action === 'station'
                          ? station.trim() || null
                          : null,
                      reason: reason.trim(),
                    }),
                  },
                )
                .then(() => {
                  if (!mounted.current) return;
                  c.refresh();
                  c.setToast('Movimiento de Cocina registrado');
                  flushSync(() => setIntent(null));
                  document.getElementById('entity-' + intent.orderId)?.focus();
                })
                .catch((err) => {
                  if (mounted.current) {
                    c.refresh();
                    setError(errorMessage(err));
                  }
                })
                .finally(() => {
                  if (mounted.current) setBusy(false);
                });
            }}
          >
            <fieldset disabled={busy || c.offline}>
              <legend>
                {intent.action === 'station'
                  ? 'Asignación de preparación'
                  : 'Cantidad de esta preparación'}
              </legend>
              {intent.action === 'recover' && (
                <>
                  <p>
                    El registro anterior quedará en el historial y el pedido
                    volverá al estado que corresponda.
                  </p>
                  <label htmlFor={id + '-source'}>
                    Estado marcado por error
                  </label>
                  <select
                    id={id + '-source'}
                    value={fromStatus}
                    onChange={(event) => {
                      setFromStatus(event.target.value as CorrectionSource);
                      setQuantity('1');
                    }}
                  >
                    {intent.line.served > 0 && (
                      <option value="served">
                        Entregadas a listas ({intent.line.served})
                      </option>
                    )}
                    {intent.line.ready > 0 && (
                      <option value="ready">
                        Listas a preparando ({intent.line.ready})
                      </option>
                    )}
                    {intent.line.preparing > 0 && (
                      <option value="preparing">
                        Preparando a pendientes ({intent.line.preparing})
                      </option>
                    )}
                  </select>
                </>
              )}
              {intent.action === 'station' ? (
                <>
                  <label htmlFor={id + '-station'}>Nueva estación</label>
                  <input
                    id={id + '-station'}
                    value={station}
                    onChange={(event) => setStation(event.target.value)}
                    maxLength={60}
                    placeholder="Sin estación"
                  />
                </>
              ) : (
                <>
                  <label htmlFor={id + '-qty'}>Unidades a mover</label>
                  <input
                    id={id + '-qty'}
                    type="number"
                    min={1}
                    max={Math.min(
                      99,
                      available(intent.action, intent.line, fromStatus),
                    )}
                    step={1}
                    required
                    value={quantity}
                    onChange={(event) => setQuantity(event.target.value)}
                  />
                  <p>
                    Disponibles al consultar:{' '}
                    {available(intent.action, intent.line, fromStatus)}. Las
                    opciones y el importe vendido se conservan.
                  </p>
                </>
              )}
              <label htmlFor={id + '-reason'}>
                {intent.action === 'recover'
                  ? 'Motivo de corrección'
                  : intent.action === 'station'
                    ? 'Motivo del cambio de estación'
                    : 'Nota del movimiento (opcional)'}
              </label>
              <textarea
                id={id + '-reason'}
                required={
                  intent.action === 'station' || intent.action === 'recover'
                }
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
              />
            </fieldset>
            <div className="actions">
              <button
                className="action-primary"
                disabled={
                  busy ||
                  c.offline ||
                  (['station', 'recover'].includes(intent.action) &&
                    !reason.trim())
                }
              >
                Confirmar movimiento
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={close}
              >
                Cerrar movimiento
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Context.Provider>
  );
}
