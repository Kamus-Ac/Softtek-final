import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { money } from '@/lib/format';
import { Eye, Wallet } from 'lucide-react';
import { CashClosePanel } from './CashClosePanel';
import { ServiceReportPanel } from './ServiceReportPanel';
export function ReportsScreen({ c }: { c: Workspace }) {
  const r = c.data.reports;
  const metrics = r
    ? [
        ['Mesas ocupadas', r.occupied + ' / ' + r.tables],
        ['Pedidos activos', r.activeOrders],
        ['Ventas registradas', money(r.revenueCents)],
        ['Reservas', r.reservations],
        ['Alertas por revisar', r.alerts],
        [
          'Primera atención',
          r.averageFirstServiceSeconds === null
            ? 'Sin datos'
            : r.averageFirstServiceSeconds + ' s',
        ],
      ]
    : [];
  return (
    <div className="reports-screen grid min-w-0 grid-cols-1 gap-4">
      <nav aria-label="Ir a un reporte" className="flex flex-wrap gap-2">
        <a href="#corte-de-caja" className="header-control min-h-11 bg-panel">
          <Wallet className="size-4" aria-hidden /> Corte de caja
        </a>
        <a
          href="#servicio-y-vision"
          className="header-control min-h-11 bg-panel"
        >
          <Eye className="size-4" aria-hidden /> Servicio y visión
        </a>
      </nav>
      <div id="corte-de-caja" tabIndex={-1} className="min-w-0 scroll-mt-32">
        <CashClosePanel key={c.base + '/cash-close'} c={c} />
      </div>
      <div
        id="servicio-y-vision"
        tabIndex={-1}
        className="min-w-0 scroll-mt-32"
      >
        <ServiceReportPanel key={c.base + '/service'} c={c} />
      </div>
      {metrics.length > 0 && (
        <details className="reports-overview rounded-xl bg-panel p-4">
          <summary className="cursor-pointer py-1 text-sm font-semibold">
            Indicadores generales
          </summary>
          <p className="mt-2 text-sm text-muted">
            Ocupación y pedidos activos reflejan el estado actual. Los demás
            indicadores abarcan el historial del restaurante.
          </p>
          <div className="metrics">
            {metrics.map(([label, value]) => (
              <article key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </article>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
