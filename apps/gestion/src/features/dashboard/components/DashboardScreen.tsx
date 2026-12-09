import {
  ArrowRight,
  Bell,
  CalendarDays,
  Clock3,
  LayoutGrid,
  ReceiptText,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { dateTime, money } from '@/lib/format';
import type { Tab } from '@/types/domain';
import { DashboardActivity } from './DashboardActivity';
import { DashboardPulse } from './DashboardPulse';
import { useDashboardSnapshot } from '../hooks/use-dashboard-snapshot';
import { Notice } from '@/components/ui/Feedback';

export function DashboardScreen({ c }: { c: Workspace }) {
  const snapshot = useDashboardSnapshot(c);
  const report = snapshot.data.reports;
  const reportAt = snapshot.updatedAt.reports;
  const metrics = [
    {
      id: 'occupancy',
      icon: LayoutGrid,
      label: 'Mesas ocupadas',
      value: report ? report.occupied + ' de ' + report.tables : '—',
      detail: 'Mesas · estado actual, incluidas las que esperan cuenta.',
      tab: 'floor',
      action: 'Ver mesas',
    },
    {
      id: 'orders',
      icon: ReceiptText,
      label: 'Pedidos activos',
      value: report ? String(report.activeOrders) : '—',
      detail: 'Pedidos · todos excepto pagados y cancelados.',
      tab: 'orders',
      action: 'Ver pedidos',
    },
    {
      id: 'revenue',
      icon: Wallet,
      label: 'Ventas registradas',
      value: report ? money(report.revenueCents) + ' MXN' : '—',
      detail: 'Importe acumulado de pedidos pagados.',
      tab: 'reports',
      action: 'Ver reporte de ventas',
    },
    {
      id: 'reservations',
      icon: CalendarDays,
      label: 'Reservas registradas',
      value: report ? String(report.reservations) : '—',
      detail: 'Reservas · acumulado de todos los estados y fechas.',
      tab: 'reservations',
      action: 'Ver reservas',
    },
    {
      id: 'alerts',
      icon: Bell,
      label: 'Alertas por revisar',
      value: report ? String(report.alerts) : '—',
      detail: 'Alertas sin confirmar por mesas sin atender.',
      tab: 'alerts',
      action: 'Ver alertas',
    },
    {
      id: 'service',
      icon: Clock3,
      label: 'Primera atención',
      value: !report
        ? '—'
        : report.averageFirstServiceSeconds === null
          ? 'Sin datos'
          : report.averageFirstServiceSeconds + ' s',
      detail: 'Promedio acumulado · visitas con primera atención registrada.',
      tab: 'reports',
      action: 'Ver reporte de atención',
    },
  ];

  return (
    <div className="dashboard">
      <div className="summary-toolbar">
        <div>
          {(!snapshot.online ||
            snapshot.loading ||
            Object.keys(snapshot.errors).length > 0) && (
            <p role="status">
              {!snapshot.online
                ? 'Sin conexión · los datos visibles no se actualizan.'
                : snapshot.loading
                  ? 'Consultando datos del restaurante…'
                  : 'Consulta incompleta · revisa los avisos de cada grupo.'}
            </p>
          )}
          <p className="summary-definition" data-testid="summary-updated">
            {reportAt ? (
              <>
                Última consulta válida de indicadores:{' '}
                <time dateTime={reportAt}>{dateTime(reportAt)}</time> · CDMX.
              </>
            ) : (
              'Sin una consulta válida de indicadores todavía.'
            )}
          </p>
        </div>
        <button
          className="secondary"
          disabled={snapshot.loading || !snapshot.online}
          onClick={snapshot.refresh}
        >
          <RefreshCw aria-hidden /> Actualizar resumen
        </button>
      </div>
      <DashboardActivity c={c} snapshot={snapshot} />
      <DashboardPulse c={c} snapshot={snapshot} />
      {snapshot.errors.reports && (
        <Notice tone="error" title="No se pudieron actualizar los indicadores">
          {snapshot.errors.reports}{' '}
          {report
            ? 'Se conservan los valores de la última consulta válida.'
            : 'Los valores no están disponibles; no representan cero.'}
        </Notice>
      )}
      <section
        aria-label="Indicadores del restaurante"
        aria-busy={snapshot.loading}
      >
        <h2 className="dashboard-section-title">Indicadores</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {metrics.map((metric) => (
            <article
              className="summary-metric flex min-w-0 flex-col rounded-xl bg-panel p-5"
              key={metric.id}
              data-testid={'metric-' + metric.id}
              aria-labelledby={'metric-title-' + metric.id}
            >
              <h3 id={'metric-title-' + metric.id}>
                <metric.icon aria-hidden /> {metric.label}
              </h3>
              <p
                className="metric-value"
                data-skeleton={!report && snapshot.loading}
              >
                {metric.value}
              </p>
              <p className="metric-detail">{metric.detail}</p>
              <button
                className="summary-link"
                onClick={() => c.navigate(metric.tab as Tab)}
              >
                {metric.action} <ArrowRight aria-hidden />
              </button>
            </article>
          ))}
        </div>
        <p className="summary-definition summary-metric-scope">
          Las cifras acumuladas incluyen todo el historial del restaurante.
        </p>
      </section>
    </div>
  );
}
