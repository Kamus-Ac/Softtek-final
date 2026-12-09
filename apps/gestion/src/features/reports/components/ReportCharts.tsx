import type { ReactNode } from 'react';
import { money } from '@/lib/format';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import type { CashClose } from '@/types/domain';

const formatHour = (hour: number) => String(hour).padStart(2, '0') + ':00';
const count = new Intl.NumberFormat('es-MX');

export function HourlyChart({
  title,
  tone,
  unit,
  points,
  empty,
}: {
  title: string;
  tone: 'sales' | 'alerts';
  unit: 'money' | 'count';
  points: { hour: number; value: number }[];
  empty: string;
}) {
  const byHour = new Map(points.map(({ hour, value }) => [hour, value]));
  const values = Array.from({ length: 24 }, (_, hour) => byHour.get(hour) ?? 0);
  const peak = Math.max(0, ...values);
  const format =
    unit === 'money' ? money : (value: number) => count.format(value);
  return (
    <figure className="report-chart" data-tone={tone} aria-label={title}>
      <figcaption>
        <h3>{title}</h3>
        <span>{peak ? format(peak) + ' · máximo por hora' : empty}</span>
      </figcaption>
      <div className="report-hourly-plot" aria-hidden="true">
        {values.map((value, hour) => (
          <div
            className="report-hour-slot"
            key={hour}
            title={formatHour(hour) + ' · ' + format(value)}
          >
            <span
              className="report-hour-bar"
              style={{ height: peak ? (value / peak) * 100 + '%' : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="report-hour-labels" aria-hidden="true">
        {[0, 6, 12, 18, 23].map((hour) => (
          <span key={hour}>{formatHour(hour)}</span>
        ))}
      </div>
      {peak > 0 && (
        <details className="report-chart-values">
          <summary>Ver valores por hora</summary>
          <dl>
            {values.map(
              (value, hour) =>
                value > 0 && (
                  <div key={hour}>
                    <dt>{formatHour(hour)}</dt>
                    <dd>{format(value)}</dd>
                  </div>
                ),
            )}
          </dl>
        </details>
      )}
    </figure>
  );
}

export function PaymentChart({ methods }: { methods: CashClose['byMethod'] }) {
  const peak = Math.max(0, ...methods.map((row) => row.totalCents));
  return (
    <figure
      className="report-chart"
      data-tone="payments"
      aria-label="Distribución de cobros"
    >
      <figcaption>
        <h3>Distribución de cobros</h3>
        <span>{peak ? 'Importe por método' : 'Sin cobros este día'}</span>
      </figcaption>
      <dl className="report-payment-plot">
        {methods.map(({ method, label, totalCents }) => (
          <div key={method}>
            <dt>{label}</dt>
            <dd>{money(totalCents)}</dd>
            <span className="report-payment-track" aria-hidden="true">
              <span
                style={{ width: peak ? (totalCents / peak) * 100 + '%' : 0 }}
              />
            </span>
          </div>
        ))}
      </dl>
    </figure>
  );
}

export function ReportTable({ children }: { children: ReactNode }) {
  return (
    <div className="report-table">
      <table>{children}</table>
    </div>
  );
}
export function ReportFeedback({
  name,
  description,
  offline,
  loading,
  error,
  hasData,
  retry,
}: {
  name: string;
  description: string;
  offline: boolean;
  loading: boolean;
  error: string;
  hasData: boolean;
  retry: () => void;
}) {
  if (offline)
    return (
      <Notice title={'Sin conexión para consultar ' + name} tone="warning">
        {hasData
          ? 'Se muestra el último informe disponible para esta fecha.'
          : 'Recupera la conexión para consultar el informe de la fecha seleccionada.'}
      </Notice>
    );
  if (error)
    return (
      <Notice
        title={'No se pudo consultar ' + name}
        tone="error"
        action={{ label: 'Reintentar informe', onClick: retry }}
      >
        {error}
        {hasData && ' Se muestra el último informe disponible para esta fecha.'}
      </Notice>
    );
  return loading ? (
    <LoadingState
      title={(hasData ? 'Actualizando ' : 'Preparando ') + name}
      description={description}
      shape={hasData ? undefined : 'chart'}
    />
  ) : null;
}
