'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { CashClose, CashCloseRow } from '@/types/domain';
import { Panel } from '@/components/ui/Controls';
import { money, errorMessage, localDate } from '@/lib/format';
import { HourlyChart, PaymentChart, ReportTable } from './ReportCharts';

function Breakdown({
  title,
  rows,
  unit,
}: {
  title: string;
  rows: CashCloseRow[];
  unit: 'quantity' | 'orders';
}) {
  return (
    <section className="cash-close-block" aria-label={title}>
      <h3>{title}</h3>
      {rows.length ? (
        <ReportTable>
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">
                {unit === 'quantity' ? 'Unidades' : 'Cuentas'}
              </th>
              <th scope="col">Importe</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td>{row[unit] ?? 0}</td>
                <td>{money(row.totalCents)}</td>
              </tr>
            ))}
          </tbody>
        </ReportTable>
      ) : (
        <p className="empty">Sin ventas cerradas este día.</p>
      )}
    </section>
  );
}

export function CashClosePanel({ c }: { c: Workspace }) {
  const [day, setDay] = useState(localDate);
  const [result, setReport] = useState<CashClose | null>(null);
  const [error, setError] = useState('');
  const { api, base, revision } = c;
  const report = result?.date === day ? result : null;

  useEffect(() => {
    let alive = true;
    api
      .request<CashClose>(
        base + '/reports/cash-close?date=' + encodeURIComponent(day),
      )
      .then((next) => {
        if (!alive) return;
        setReport(next);
        setError('');
      })
      .catch((reason: unknown) => alive && setError(errorMessage(reason)));
    return () => {
      alive = false;
    };
  }, [api, base, day, revision]);

  const totals: [string, string][] = report
    ? [
        ['Ventas cerradas', money(report.grossSalesCents)],
        ['Devoluciones', money(report.refundsCents)],
        ['Venta neta', money(report.netSalesCents)],
        ['Cobrado en caja', money(report.collectedCents)],
        ['Cuentas cerradas', String(report.closedVisits)],
        [
          'Ticket promedio',
          report.averageTicketCents === null
            ? 'Sin datos'
            : money(report.averageTicketCents),
        ],
        ['Pedidos cobrados', String(report.paidOrders)],
        ['Pedidos cancelados', String(report.cancelledOrders)],
      ]
    : [];

  return (
    <div className="cash-close-root">
      <Panel
        title="Corte de caja"
        actions={
          <>
            <label className="cash-close-date">
              Día
              <input
                type="date"
                value={day}
                max={localDate()}
                onChange={(event) => {
                  if (!event.target.value) return;
                  setError('');
                  setDay(event.target.value);
                }}
              />
            </label>
            <button
              type="button"
              disabled={!report}
              onClick={() => window.print()}
            >
              Imprimir corte
            </button>
          </>
        }
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!report && !error && <p role="status">Calculando corte…</p>}
        {report && (
          <div className="cash-close" aria-live="polite">
            <p className="cash-close-meta">
              Día {report.date} · Hora de Ciudad de México · Registro interno
            </p>
            <div className="report-chart-grid">
              <HourlyChart
                title="Ventas cerradas por hora"
                tone="sales"
                unit="money"
                points={report.byHour.map(({ hour, totalCents }) => ({
                  hour,
                  value: totalCents,
                }))}
                empty="Sin ventas cerradas este día"
              />
              <PaymentChart methods={report.byMethod} />
            </div>
            <div className="metrics report-detail-metrics">
              {totals.map(([label, value]) => (
                <article key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </div>
            <section
              className="cash-close-block"
              aria-label="Cobros por método"
            >
              <h3>Cobros por método</h3>
              <ReportTable>
                <tbody>
                  {report.byMethod.map((row) => (
                    <tr key={row.method}>
                      <th scope="row">{row.label}</th>
                      <td>{money(row.totalCents)}</td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row">Devoluciones</th>
                    <td>−{money(report.refundsCents)}</td>
                  </tr>
                </tbody>
              </ReportTable>
              {report.quickCheckoutCents > 0 && (
                <small>
                  Efectivo incluye {money(report.quickCheckoutCents)} de cobros
                  rápidos sin desglose de abonos.
                </small>
              )}
            </section>
            <Breakdown
              title="Ventas por producto"
              rows={report.byProduct}
              unit="quantity"
            />
            <Breakdown
              title="Cierres por persona"
              rows={report.byStaff}
              unit="orders"
            />
            {report.date === localDate() && (
              <p className="cash-close-meta">
                Ahora: {report.openTables} mesas abiertas con{' '}
                {money(report.pendingCents)} en pedidos por cobrar.
              </p>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}
