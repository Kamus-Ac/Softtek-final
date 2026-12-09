'use client';
import { useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { ServiceReport } from '@/types/domain';
import { Panel } from '@/components/ui/Controls';
import { dateTime, localDate } from '@/lib/format';
import { HourlyChart, ReportFeedback, ReportTable } from './ReportCharts';
import { useDatedReport } from '../hooks/use-dated-report';

export const duration = (seconds: number | null) => {
  if (seconds === null) return 'Sin datos';
  const total = Math.max(0, Math.round(seconds));
  return total < 60
    ? total + ' s'
    : Math.floor(total / 60) +
        ' min ' +
        String(total % 60).padStart(2, '0') +
        ' s';
};

export function ServiceReportPanel({ c }: { c: Workspace }) {
  const [day, setDay] = useState(localDate);
  const { report, error, loading, retry } = useDatedReport<ServiceReport>(
    c,
    'service',
    day,
  );

  const peak = report?.alertsByHour.reduce(
    (best, row) => (row.alerts > (best?.alerts ?? 0) ? row : best),
    undefined as ServiceReport['alertsByHour'][number] | undefined,
  );
  const metrics: [string, string][] = report
    ? [
        [
          'Primera atención promedio',
          duration(report.averageFirstServiceSeconds),
        ],
        [
          'Atenciones tardías',
          `${report.lateVisits} de ${report.servedVisits} (umbral ${duration(report.thresholdSeconds)})`,
        ],
        ['Alertas de visión', String(report.alerts)],
        [
          'Respuesta promedio a alertas',
          duration(report.averageResponseSeconds),
        ],
        ['Alertas sin atender', String(report.pendingAlerts)],
        [
          'Hora con más alertas',
          peak
            ? `${String(peak.hour).padStart(2, '0')}:00 (${peak.alerts})`
            : 'Sin alertas',
        ],
      ]
    : [];

  return (
    <div className="service-report-root">
      <Panel
        title="Servicio y visión"
        actions={
          <label className="cash-close-date">
            Día
            <input
              type="date"
              value={day}
              max={localDate()}
              onChange={(event) => {
                if (!event.target.value) return;
                setDay(event.target.value);
              }}
            />
          </label>
        }
      >
        <ReportFeedback
          name="el informe de servicio y visión"
          description="Estamos reuniendo los tiempos de atención y las alertas de la fecha seleccionada."
          offline={c.offline}
          loading={loading}
          error={error}
          hasData={!!report}
          retry={retry}
        />
        {report && (
          <div aria-live="polite">
            <p className="cash-close-meta">
              {report.date} · {report.visits} visitas abiertas · Hora de Ciudad
              de México
            </p>
            <HourlyChart
              title="Alertas de visión por hora"
              tone="alerts"
              unit="count"
              points={report.alertsByHour.map(({ hour, alerts }) => ({
                hour,
                value: alerts,
              }))}
              empty="Sin alertas de visión este día"
            />
            <div className="metrics report-detail-metrics">
              {metrics.map(([label, value]) => (
                <article key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </div>
            <section
              className="cash-close-block"
              aria-label="Atención por mesa"
            >
              <h3>Atención por mesa</h3>
              {report.tables.length ? (
                <ReportTable>
                  <thead>
                    <tr>
                      <th scope="col">Mesa</th>
                      <th scope="col">Visitas</th>
                      <th scope="col">Primera atención</th>
                      <th scope="col">Más lenta</th>
                      <th scope="col">Alertas</th>
                      <th scope="col">Respuesta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.tables.map((row) => (
                      <tr
                        key={row.tableId}
                        className={row.pendingAlerts ? 'service-pending' : ''}
                      >
                        <th scope="row">{row.label}</th>
                        <td>{row.visits}</td>
                        <td>{duration(row.averageFirstServiceSeconds)}</td>
                        <td>{duration(row.maxFirstServiceSeconds)}</td>
                        <td>
                          {row.alerts}
                          {row.pendingAlerts > 0 &&
                            ` (${row.pendingAlerts} sin atender)`}
                        </td>
                        <td>{duration(row.averageResponseSeconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </ReportTable>
              ) : (
                <p className="empty">Sin visitas ni alertas este día.</p>
              )}
            </section>
            <section className="cash-close-block" aria-label="Alertas del día">
              <h3>Alertas del día</h3>
              {report.recentAlerts.length ? (
                <ul className="service-alerts">
                  {report.recentAlerts.map((alert) => (
                    <li key={alert.id}>
                      <strong>{alert.label}</strong> ·{' '}
                      {dateTime(alert.occurredAt)} ·{' '}
                      {alert.acknowledgedAt
                        ? 'atendida en ' + duration(alert.responseSeconds)
                        : 'sin atender'}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty">La cámara no generó alertas este día.</p>
              )}
            </section>
          </div>
        )}
      </Panel>
    </div>
  );
}
