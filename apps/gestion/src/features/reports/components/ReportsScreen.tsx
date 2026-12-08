import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel } from '@/components/ui/Controls';
import { money } from '@/lib/format';
import { CashClosePanel } from './CashClosePanel';
import { ServiceReportPanel } from './ServiceReportPanel';
export function ReportsScreen({ c }: { c: Workspace }) {
  const r = c.data.reports;
  if (!r) return null;
  const metrics = [
    ['Mesas ocupadas', r.occupied + ' / ' + r.tables],
    ['Pedidos activos', r.activeOrders],
    ['Ventas registradas', money(r.revenueCents)],
    ['Reservas', r.reservations],
    ['Alertas pendientes', r.alerts],
    [
      'Primera atención',
      r.averageFirstServiceSeconds === null
        ? 'Sin datos'
        : r.averageFirstServiceSeconds + ' s',
    ],
  ];
  return (
    <>
      <div className="metrics">
        {metrics.map(([label, value]) => (
          <article key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <ServiceReportPanel c={c} />
      <CashClosePanel c={c} />
      <Panel
        title="Recorrido de prueba"
        actions={
          <button onClick={() => c.navigate('settings')}>
            Ir a configuración
          </button>
        }
      >
        <ol className="steps">
          <li>Configura el perfil, mesas, menú y equipo.</li>
          <li>Diseña y publica la página del restaurante.</li>
          <li>Reserva desde la web pública y registra la llegada aquí.</li>
          <li>Toma un pedido, prepáralo en cocina y márcalo como entregado.</li>
          <li>Solicita la cuenta, registra el cobro demo y libera la mesa.</li>
          <li>Prueba visión y revisa las alertas y los reportes.</li>
        </ol>
        <p>
          Los importes son registros locales de prueba. El correo se consulta en
          Correos demo.
        </p>
      </Panel>
    </>
  );
}
