import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { dateTime, money } from '@/lib/format';
import type { Tab } from '@/types/domain';
import { DashboardActivity } from './DashboardActivity';
import { DashboardPulse } from './DashboardPulse';
import { DashboardIcon } from './DashboardIcon';
import { useDashboardSnapshot } from '../hooks/use-dashboard-snapshot';

export function DashboardScreen({ c }: { c: Workspace }) {
  const snapshot = useDashboardSnapshot(c);
  const report = snapshot.data.reports;
  const reportAt = snapshot.updatedAt.reports;
  const metrics = [
    {
      id: 'occupancy',
      label: 'Mesas ocupadas',
      value: report ? report.occupied + ' de ' + report.tables : '—',
      detail: 'Mesas · estado actual, incluidas las que esperan cuenta.',
      tab: 'floor',
      action: 'Ver mesas',
      period: 'Estado actual',
    },
    {
      id: 'orders',
      label: 'Pedidos activos',
      value: report ? String(report.activeOrders) : '—',
      detail: 'Pedidos · todos excepto pagados y cancelados.',
      tab: 'orders',
      action: 'Ver pedidos',
      period: 'Estado actual',
    },
    {
      id: 'revenue',
      label: 'Ventas registradas',
      value: report ? money(report.revenueCents) + ' MXN' : '—',
      detail: 'Acumulado de pedidos pagados · registro demo, no pago bancario.',
      tab: 'reports',
      action: 'Ver reporte de ventas',
      period: 'Histórico disponible',
    },
    {
      id: 'reservations',
      label: 'Reservas registradas',
      value: report ? String(report.reservations) : '—',
      detail: 'Reservas · acumulado de todos los estados y fechas.',
      tab: 'reservations',
      action: 'Ver reservas',
      period: 'Histórico disponible',
    },
    {
      id: 'alerts',
      label: 'Alertas pendientes',
      value: report ? String(report.alerts) : '—',
      detail: 'Alertas de mesa sin atender · aún no reconocidas.',
      tab: 'alerts',
      action: 'Ver alertas',
      period: 'Por atender',
    },
    {
      id: 'service',
      label: 'Primera atención',
      value: !report
        ? '—'
        : report.averageFirstServiceSeconds === null
          ? 'Sin datos'
          : report.averageFirstServiceSeconds + ' s',
      detail: 'Promedio acumulado · visitas con primera atención registrada.',
      tab: 'reports',
      action: 'Ver reporte de atención',
      period: 'Promedio histórico',
    },
  ];
  return (
    <div className="dashboard">
      <section
        className="dashboard-intro"
        aria-labelledby="dashboard-intro-title"
      >
        <div className="dashboard-intro-copy">
          <span className="dashboard-kicker">TU CENTRO DE OPERACIONES</span>
          <h2 id="dashboard-intro-title">Tu operación, a la vista.</h2>
          <p>
            Mesas, pedidos y pendientes de {c.restaurant!.name}, en un mismo
            lugar.
          </p>
          <div className="dashboard-hero-actions">
            <button
              className="dashboard-primary"
              disabled={c.busy || c.offline || !snapshot.online}
              onClick={() => void c.run(() => c.newOrder())}
            >
              <DashboardIcon name="plus" /> Nuevo pedido
            </button>
            <button
              className="dashboard-ghost"
              onClick={() => c.navigate('kitchen')}
            >
              <DashboardIcon name="orders" /> Ver cocina
            </button>
          </div>
        </div>
        <div className="dashboard-hero-aside">
          <span className="dashboard-mode">BETA · REGISTROS DE PRUEBA</span>
          <div className="dashboard-hero-symbol" aria-hidden="true">
            <DashboardIcon name="occupancy" />
          </div>
          <p>
            Una sola vista.
            <br />
            <strong>Tu información, en contexto.</strong>
          </p>
        </div>
      </section>
      <div className="summary-toolbar">
        <div className="summary-sync">
          <span
            className={
              'summary-sync-icon' +
              (!snapshot.online || Object.keys(snapshot.errors).length
                ? ' is-stale'
                : '')
            }
            aria-hidden="true"
          >
            <DashboardIcon name="refresh" />
          </span>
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
        </div>
        <button
          className="dashboard-refresh"
          disabled={snapshot.loading || !snapshot.online}
          onClick={snapshot.refresh}
        >
          <DashboardIcon name="refresh" />
          Actualizar resumen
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
            className={'summary-metric metric-' + metric.id}
            key={metric.id}
            data-testid={'metric-' + metric.id}
            aria-labelledby={'metric-title-' + metric.id}
          >
            <div className="metric-heading">
              <span className="metric-icon">
                <DashboardIcon name={metric.id} />
              </span>
              <span className="metric-period">{metric.period}</span>
            </div>
            <h3 id={'metric-title-' + metric.id}>{metric.label}</h3>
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
              {metric.action}
            </button>
          </article>
        ))}
      </section>
      <DashboardPulse c={c} snapshot={snapshot} />
      <DashboardActivity c={c} snapshot={snapshot} />
      <p className="summary-definition dashboard-footnote">
        <DashboardIcon name="info" />
        Fuente: API del restaurante. Los acumulados incluyen todo el historial
        disponible; no equivalen a ventas o reservas de hoy. Las métricas no
        tienen filtro de fechas todavía.
      </p>
    </div>
  );
}
