import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { money } from '@/lib/format';
import type { Tab } from '@/types/domain';
import { DashboardActivity } from './DashboardActivity';

export function DashboardScreen({ c }: { c: Workspace }) {
  const report = c.data.reports;
  if (!report) return null;
  const metrics = [
    {
      id: 'occupancy',
      label: 'Mesas ocupadas',
      value: report.occupied + ' de ' + report.tables,
      detail: 'Mesas · estado actual, incluidas las que esperan cuenta.',
      tab: 'floor',
      action: 'Ver mesas',
    },
    {
      id: 'orders',
      label: 'Pedidos activos',
      value: String(report.activeOrders),
      detail: 'Pedidos · todos excepto pagados y cancelados.',
      tab: 'orders',
      action: 'Ver pedidos',
    },
    {
      id: 'revenue',
      label: 'Ventas registradas',
      value: money(report.revenueCents) + ' MXN',
      detail: 'Acumulado de pedidos pagados · registro demo, no pago bancario.',
      tab: 'reports',
      action: 'Ver reporte de ventas',
    },
    {
      id: 'reservations',
      label: 'Reservas registradas',
      value: String(report.reservations),
      detail: 'Reservas · acumulado de todos los estados y fechas.',
      tab: 'reservations',
      action: 'Ver reservas',
    },
    {
      id: 'alerts',
      label: 'Alertas pendientes',
      value: String(report.alerts),
      detail: 'Alertas de mesa sin atender · aún no reconocidas.',
      tab: 'alerts',
      action: 'Ver alertas',
    },
    {
      id: 'service',
      label: 'Primera atención',
      value:
        report.averageFirstServiceSeconds === null
          ? 'Sin datos'
          : report.averageFirstServiceSeconds + ' s',
      detail: 'Promedio acumulado · visitas con primera atención registrada.',
      tab: 'reports',
      action: 'Ver reporte de atención',
    },
  ];

  return (
    <div className="dashboard">
      <section
        className="dashboard-intro"
        aria-labelledby="dashboard-intro-title"
      >
        <div>
          <h2 id="dashboard-intro-title">Operación a la vista</h2>
          <p>
            Consulta la situación de {c.restaurant!.name} y sus registros
            disponibles.
          </p>
        </div>
        <span className="dashboard-mode">Beta · registros de prueba</span>
      </section>
      <section
        aria-label="Indicadores del restaurante"
        className="summary-metrics"
      >
        {metrics.map((metric) => (
          <article
            className="summary-metric"
            key={metric.id}
            data-testid={'metric-' + metric.id}
            aria-labelledby={'metric-title-' + metric.id}
          >
            <h3 id={'metric-title-' + metric.id}>{metric.label}</h3>
            <p className="metric-value">{metric.value}</p>
            <p className="metric-detail">{metric.detail}</p>
            <button
              className="summary-link"
              onClick={() => c.navigate(metric.tab as Tab)}
            >
              {metric.action}
            </button>
          </article>
        ))}
      </section>
      <p className="summary-definition">
        Fuente: API del restaurante. Los acumulados incluyen todo el historial
        disponible; no equivalen a ventas o reservas de hoy. Las métricas no
        tienen filtro de fechas todavía.
      </p>
      <DashboardActivity c={c} />
    </div>
  );
}
