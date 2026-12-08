'use client';
import { useId, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { Modal as WorkspaceModal } from '@/types/domain';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Modal } from '@/components/ui/Modal';
import { Status } from '@/components/ui/Controls';
import { labels, manager, service } from '@/config/navigation';
import { money } from '@/lib/format';
import { TableBalance } from '@/features/orders/components/TableBalance';
import { useFloorState } from '../hooks/use-floor-state';
import { TableVisitPanel } from './TableVisitPanel';
import { TableControlPanel } from './TableControlPanel';

type Detail = Extract<WorkspaceModal, { kind: 'table-detail' }>;
export function TableDetails({ c, detail }: { c: Workspace; detail: Detail }) {
  const snapshot = useFloorState(c);
  const current = snapshot.state?.tables.find(
    (row) => row.id === detail.table.id,
  );
  const table = current || detail.table;
  const [section, setSection] = useState('service');
  const [balanceReady, setBalanceReady] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const canServe = service(c.session!.user.role);
  const canManage = manager(c.session!.user.role);
  const paused =
    c.busy ||
    c.offline ||
    snapshot.loading ||
    !!snapshot.error ||
    snapshot.expired ||
    !current;
  const available = !table.availability || table.availability === 'ready';
  const close = () => {
    if (!c.busy) c.setModal(null);
  };
  const action = (name: string) =>
    void c.run(async () => {
      const result = await c.mutate<{
        totalCents?: number;
        paymentMode?: string;
      }>('/tables/' + table.id + '/' + name);
      c.setModal(null);
      c.setToast(
        result.paymentMode
          ? 'Cobro registrado: ' + money(result.totalCents || 0)
          : 'Mesa actualizada',
      );
    });
  const sections = [
    ['service', 'Servicio'],
    ...(canServe
      ? [
          ['account', 'Cuenta'],
          ['manage', 'Administración'],
        ]
      : []),
  ];
  return (
    <Modal title={table.label} close={close} className="table-details">
      <button className="table-detail-close" onClick={close} disabled={c.busy}>
        Cerrar <X size={18} aria-hidden="true" />
      </button>
      <div className="table-detail-caption">
        <Status value={table.status} />
        <span>Capacidad {table.seats} personas</span>
        {current?.assignedWaiterName && (
          <span>Responsable: {current.assignedWaiterName}</span>
        )}
      </div>
      <div
        role="tablist"
        aria-label="Información de la mesa"
        className="table-detail-tabs"
        ref={tabs}
        onKeyDown={(event) => {
          const buttons = Array.from(
            tabs.current!.querySelectorAll<HTMLButtonElement>('[role=tab]'),
          );
          const index = buttons.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const next =
            event.key === 'ArrowRight'
              ? (index + 1) % buttons.length
              : event.key === 'ArrowLeft'
                ? (index - 1 + buttons.length) % buttons.length
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? buttons.length - 1
                    : -1;
          if (next >= 0) {
            event.preventDefault();
            buttons[next].click();
            buttons[next].focus();
          }
        }}
      >
        {sections.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            id={id + '-tab-' + key}
            aria-controls={id + '-panel-' + key}
            aria-selected={section === key}
            tabIndex={section === key ? 0 : -1}
            onClick={() => setSection(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="table-detail-body">
        {(c.offline || snapshot.error || snapshot.expired) && (
          <p className="table-detail-notice" role="alert">
            {c.offline
              ? 'Sin conexión. Conservamos lo que estás capturando; las acciones están pausadas.'
              : 'No se pudo actualizar la mesa. Los datos anteriores son de consulta.'}{' '}
            <button
              disabled={c.offline || snapshot.loading}
              onClick={c.refresh}
            >
              Actualizar datos
            </button>
          </p>
        )}
        {c.error && (
          <p className="table-detail-notice" role="alert">
            {c.error}
          </p>
        )}
        {snapshot.loading && <p role="status">Actualizando mesa…</p>}
        <section
          className="table-detail-panel"
          role="tabpanel"
          id={id + '-panel-service'}
          aria-labelledby={id + '-tab-service'}
          hidden={section !== 'service'}
        >
          {current ? (
            <TableVisitPanel
              c={c}
              table={current}
              now={snapshot.now}
              disabled={paused}
            />
          ) : (
            !snapshot.loading && (
              <p>
                No hay información actual de esta mesa. Actualiza para
                continuar.
              </p>
            )
          )}
        </section>
        {canServe && (
          <>
            <section
              className="table-detail-panel"
              role="tabpanel"
              id={id + '-panel-account'}
              aria-labelledby={id + '-tab-account'}
              hidden={section !== 'account'}
            >
              <div className="table-detail-section-heading">
                <span className="floor-eyebrow">PEDIDOS Y COBRO</span>
                <h3>La cuenta, en un solo lugar</h3>
                <p>Revisa lo consumido y el saldo antes de liberar la mesa.</p>
              </div>
              <TableBalance
                c={c}
                tableId={table.id}
                onReady={setBalanceReady}
              />
              {table.status !== 'free' && (
                <div className="table-account-actions">
                  <button
                    className="secondary"
                    disabled={paused || table.status === 'bill'}
                    onClick={() => action('request-bill')}
                  >
                    Solicitar cuenta
                  </button>
                  <button
                    className="action-success"
                    disabled={paused || !balanceReady}
                    onClick={() => action('checkout')}
                  >
                    Registrar cobro y liberar
                  </button>
                  <small>
                    Para liberar, todos los pedidos deben estar entregados y los
                    abonos registrados deben cubrir el saldo.
                  </small>
                </div>
              )}
            </section>
            <section
              className="table-detail-panel"
              role="tabpanel"
              id={id + '-panel-manage'}
              aria-labelledby={id + '-tab-manage'}
              hidden={section !== 'manage'}
            >
              {current && (
                <TableControlPanel c={c} table={current} disabled={paused} />
              )}
              {canManage && (
                <details className="table-detail-settings">
                  <summary>Configuración de la mesa</summary>
                  <p>
                    Nombre y capacidad pertenecen a la mesa, no a la visita
                    actual.
                  </p>
                  <button
                    className="secondary"
                    disabled={paused}
                    onClick={() => c.setModal({ kind: 'table', table })}
                  >
                    Editar mesa
                  </button>
                  <div className="table-detail-danger">
                    <h4>Retirar del salón</h4>
                    <p>
                      Solo se permite si no hay visita, pedidos o reservas
                      pendientes.
                    </p>
                    {retiring ? (
                      <>
                        <p role="alert">¿Retirar {table.label} del salón?</p>
                        <button
                          className="danger"
                          disabled={paused}
                          onClick={() =>
                            void c.run(async () => {
                              await c.mutate('/tables/' + table.id, 'DELETE');
                              c.setModal(null);
                            })
                          }
                        >
                          Confirmar retiro de mesa
                        </button>
                        <button
                          className="secondary"
                          disabled={c.busy}
                          onClick={() => setRetiring(false)}
                        >
                          Conservar mesa
                        </button>
                      </>
                    ) : (
                      <button
                        className="danger"
                        disabled={paused}
                        onClick={() => setRetiring(true)}
                      >
                        Retirar mesa
                      </button>
                    )}
                  </div>
                </details>
              )}
            </section>
          </>
        )}
      </div>
      <footer className="table-detail-footer">
        <p>
          {!available
            ? (table.availability === 'cleaning'
                ? 'En limpieza'
                : 'Mesa bloqueada') +
              (current?.reason ? ' · ' + current.reason : '')
            : table.status === 'free'
              ? 'Lista para recibir una nueva visita'
              : (current?.activeOrders ?? detail.orders.length) +
                ' pedidos activos · ' +
                (labels[table.status] || table.status)}
        </p>
        <div className="actions">
          {canServe && (
            <>
              {table.status === 'free' && (
                <button
                  className="secondary"
                  disabled={paused || !available}
                  onClick={() => action('occupy')}
                >
                  Ocupar mesa
                </button>
              )}
              {table.status !== 'free' && section !== 'account' && (
                <button
                  className="secondary"
                  onClick={() => setSection('account')}
                >
                  Ver cuenta
                </button>
              )}
              <button
                className="inline-flex items-center gap-2"
                disabled={paused || !available}
                onClick={() => void c.run(() => c.newOrder(table.id))}
              >
                Tomar pedido <ArrowRight size={16} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </footer>
    </Modal>
  );
}
