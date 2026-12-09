import { Armchair, ConciergeBell } from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { DashboardSnapshot } from '../hooks/use-dashboard-snapshot';
import { labels } from '@/config/navigation';

export function DashboardPulse({
  c,
  snapshot,
}: {
  c: Workspace;
  snapshot: DashboardSnapshot;
}) {
  const { reports, tables, orders } = snapshot.data;
  const freeTables = tables?.filter((table) => table.status === 'free').length;
  const percentage =
    reports && reports.tables
      ? Math.round((reports.occupied / reports.tables) * 100)
      : null;
  const stages = [
    ['new', 'Por preparar'],
    ['preparing', 'En preparación'],
    ['ready', 'Listos para salir'],
  ];
  const counts = stages.map(
    ([status]) => orders?.filter((order) => order.status === status).length,
  );
  const maximum = Math.max(1, ...counts.map((count) => count ?? 0));
  return (
    <div className="dashboard-pulse">
      <section className="dashboard-salon" aria-labelledby="salon-title">
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-kicker">EL PULSO DEL RESTAURANTE</span>
            <h2 id="salon-title">Cada mesa cuenta</h2>
          </div>
          <button className="summary-link" onClick={() => c.navigate('floor')}>
            Abrir plano de mesas
          </button>
        </div>
        <div className="dashboard-salon-body">
          <div className="dashboard-occupancy">
            <div
              className={
                'occupancy-ring' + (percentage === null ? ' is-unknown' : '')
              }
              style={
                percentage === null
                  ? undefined
                  : {
                      background:
                        'conic-gradient(var(--ui-fill-success) ' +
                        percentage +
                        '%, var(--ui-subtle) 0)',
                    }
              }
              aria-label={
                percentage === null
                  ? 'Ocupación no disponible'
                  : 'Ocupación ' + percentage + ' por ciento'
              }
            >
              <div>
                <strong>{percentage === null ? '—' : percentage + '%'}</strong>
                <span>ocupación</span>
              </div>
            </div>
            <p>
              {tables
                ? freeTables +
                  ' de ' +
                  tables.length +
                  ' mesas con estado Libre'
                : 'Esperando mesas'}
            </p>
            <span>Comprueba limpieza y bloqueos en Mesas.</span>
          </div>
          <div className="salon-overview">
            <div
              className="salon-table-grid"
              aria-label="Vista rápida de mesas, sin escala"
            >
              {tables?.slice(0, 12).map((table) => (
                <button
                  key={table.id}
                  className={'salon-table is-' + table.status}
                  onClick={() => c.navigate('floor', table.id)}
                >
                  <Armchair aria-hidden="true" />
                  <strong>{table.label}</strong>
                  <span>{labels[table.status] || table.status}</span>
                </button>
              ))}
            </div>
            {!tables && (
              <p className="metric-warning">
                Mesas no disponibles; no representa un salón vacío.
              </p>
            )}
            {tables?.length === 0 && <p>No hay mesas registradas.</p>}
            <p className="salon-caption">
              Vista rápida sin escala · hasta 12 mesas.{' '}
              {(!snapshot.online || snapshot.errors.tables) &&
              snapshot.updatedAt.tables
                ? 'Datos anteriores de mesas.'
                : 'Consulta el plano para ver su distribución.'}
            </p>
          </div>
        </div>
      </section>
      <section
        className="dashboard-kitchen"
        aria-labelledby="kitchen-pulse-title"
      >
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-kicker">DE LA COCINA A LA MESA</span>
            <h2 id="kitchen-pulse-title">Servicio en marcha</h2>
          </div>
          <span className="kitchen-symbol">
            <ConciergeBell aria-hidden="true" />
          </span>
        </div>
        <div className="kitchen-stages">
          {stages.map(([status, label], index) => (
            <div className={'kitchen-stage stage-' + status} key={status}>
              <div>
                <span>{label}</span>
                <strong>{counts[index] ?? '—'}</strong>
              </div>
              <div className="kitchen-track">
                <span
                  style={{
                    width: ((counts[index] ?? 0) / maximum) * 100 + '%',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="salon-caption">
          {!orders
            ? 'Pedidos no disponibles.'
            : !snapshot.online || snapshot.errors.orders
              ? 'Datos anteriores de pedidos.'
              : 'Pedidos de la última consulta.'}{' '}
          Excluye entregados, pagados y cancelados; no es una tendencia por
          hora.
        </p>
        <button
          className="dashboard-kitchen-link"
          onClick={() => c.navigate('kitchen')}
        >
          Ir al tablero de cocina
        </button>
      </section>
    </div>
  );
}
