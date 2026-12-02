import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { dateTime } from '@/lib/format';
import type { Tab } from '@/types/domain';

type Activity = { id: string; title: string; detail: string };
export function DashboardActivity({ c }: { c: Workspace }) {
  const tableName = (id: string | null) =>
    c.data.tables?.find((t) => t.id === id)?.label || 'Mesa no disponible';
  const groups: {
    id: string;
    title: string;
    tab: Tab;
    empty: string;
    items: Activity[];
  }[] = [
    {
      id: 'waiting',
      title: 'Mesas sin atender',
      tab: 'floor',
      empty: 'No hay mesas con estado sin atender.',
      items: (c.data.tables || [])
        .filter((t) => t.status === 'waiting')
        .map((t) => ({
          id: t.id,
          title: t.label,
          detail: 'Revisar atención de la mesa',
        })),
    },
    {
      id: 'ready',
      title: 'Listos para entregar',
      tab: 'orders',
      empty: 'No hay pedidos listos por entregar.',
      items: (c.data.orders || [])
        .filter((o) => o.status === 'ready')
        .map((o) => ({ id: o.id, title: o.tableLabel, detail: o.item })),
    },
    {
      id: 'confirmed',
      title: 'Reservas por recibir',
      tab: 'reservations',
      empty: 'No hay reservas confirmadas por recibir.',
      items: (c.data.reservations || [])
        .filter((r) => r.status === 'confirmed')
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
        .map((r) => ({
          id: r.id,
          title: r.name + ' · ' + r.tableLabel,
          detail: dateTime(r.startsAt) + ' · ' + r.guests + ' personas',
        })),
    },
    {
      id: 'attention',
      title: 'Alertas por revisar',
      tab: 'alerts',
      empty: 'Sin alertas pendientes en los últimos 100 eventos.',
      items: (c.data.events || [])
        .filter((e) => e.eventType === 'table_unattended' && !e.acknowledgedAt)
        .map((e) => ({
          id: e.id,
          title: tableName(e.tableId),
          detail: 'Sin atender · ' + dateTime(e.occurredAt),
        })),
    },
  ];
  return (
    <section aria-labelledby="activity-title">
      <div className="activity-heading">
        <h2 id="activity-title">Pendientes operativos</h2>
        <p>
          Hasta cuatro por grupo. Las reservas incluyen fechas pasadas aún
          confirmadas; revisa su fecha. Las alertas se consultan entre los
          últimos 100 eventos.
        </p>
      </div>
      <div className="activity-grid">
        {groups.map((group) => (
          <section
            className="activity-group"
            key={group.id}
            aria-labelledby={'activity-' + group.id}
          >
            <h3 id={'activity-' + group.id}>{group.title}</h3>
            {group.items.length ? (
              <ul>
                {group.items.slice(0, 4).map((item) => (
                  <li key={item.id}>
                    <button
                      className="activity-item"
                      onClick={() => c.navigate(group.tab, item.id)}
                    >
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                      <span className="activity-action">
                        Abrir en{' '}
                        {group.tab === 'floor'
                          ? 'Mesas'
                          : group.tab === 'orders'
                            ? 'Pedidos'
                            : group.tab === 'reservations'
                              ? 'Reservas'
                              : 'Alertas'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="activity-empty">{group.empty}</p>
            )}
            <button
              className="summary-link"
              onClick={() => c.navigate(group.tab)}
            >
              Ver sección completa: {group.title.toLowerCase()}
            </button>
          </section>
        ))}
      </div>
    </section>
  );
}
