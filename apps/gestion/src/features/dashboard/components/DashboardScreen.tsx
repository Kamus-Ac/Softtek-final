import {
  ArrowRight,
  Bell,
  CalendarDays,
  Clock3,
  LayoutGrid,
  Plus,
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
      detail: 'Acumulado de pedidos pagados · registro demo, no pago bancario.',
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
      label: 'Alertas pendientes',
      value: report ? String(report.alerts) : '—',
      detail: 'Alertas de mesa sin atender · aún no reconocidas.',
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
      <section
        className="dashboard-intro"
        aria-labelledby="dashboard-intro-title"
      >
        <h2 id="dashboard-intro-title">Indicadores</h2>
        <span className="dashboard-mode">Beta · registros de prueba</span>
        <div
          className="dashboard-actions"
          role="group"
          aria-label="Accesos de servicio"
        >
          <button
            className="secondary"
            disabled={c.busy || c.offline || !snapshot.online}
            onClick={() => void c.run(() => c.newOrder())}
          >
            <Plus aria-hidden /> Nuevo pedido
          </button>
          <button className="secondary" onClick={() => c.navigate('kitchen')}>
            Ver cocina
          </button>
        </div>
      </section>
      <div className="summary-toolbar">
        <div>
          <p role="status">
            {!snapshot.online
              ? 'Sin conexión · los datos visibles no se actualizan.'
              : snapshot.loading
                ? 'Consultando datos del restaurante…'
                : Object.keys(snapshot.errors).length
                  ? 'Consulta incompleta · revisa los avisos de cada grupo.'
                  : 'Consulta completada.'}
          </p>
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
      {snapshot.errors.reports && (
        <p className="error" role="alert">
          No se pudieron actualizar los indicadores: {snapshot.errors.reports}{' '}
          {report
            ? 'Se conservan los valores de la última consulta válida.'
            : 'Los valores no están disponibles; no representan cero.'}
        </p>
      )}
      <section
        aria-label="Indicadores del restaurante"
        className="summary-metrics"
        aria-busy={snapshot.loading}
      >
        {metrics.map((metric) => (
          <article
            className="summary-metric"
            key={metric.id}
            data-testid={'metric-' + metric.id}
            aria-labelledby={'metric-title-' + metric.id}
          >
            <h3 id={'metric-title-' + metric.id}>
              <metric.icon aria-hidden /> {metric.label}
            </h3>
            <p className="metric-value">{metric.value}</p>
            <p className="metric-detail">{metric.detail}</p>
            {(!snapshot.online || snapshot.errors.reports) && report && (
              <p className="metric-warning">
                Datos anteriores · consulta la fecha de actualización.
              </p>
            )}
            {!report && (
              <span className="metric-warning">
                {snapshot.loading ? 'Consultando…' : 'Dato no disponible'}
              </span>
            )}
            <button
              className="summary-link"
              onClick={() => c.navigate(metric.tab as Tab)}
            >
              {metric.action} <ArrowRight aria-hidden />
            </button>
          </article>
        ))}
      </section>
      <p className="summary-definition">
        Fuente: API del restaurante. Los acumulados incluyen todo el historial
        disponible; no equivalen a ventas o reservas de hoy. Las métricas no
        tienen filtro de fechas todavía.
      </p>
      <DashboardPulse c={c} snapshot={snapshot} />
      <DashboardActivity c={c} snapshot={snapshot} />
    </div>
  );
}
