import {
  Activity as ActivityIcon,
  ArrowRight,
  Bell,
  CalendarDays,
  ChefHat,
  Clock3,
  type LucideIcon,
} from 'lucide-react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { dateTime } from '@/lib/format';
import type { Tab } from '@/types/domain';
import type {
  DashboardSnapshot,
  DashboardSource,
} from '../hooks/use-dashboard-snapshot';

type Activity = { id: string; title: string; detail: string };
export function DashboardActivity({
  c,
  snapshot,
}: {
  c: Workspace;
  snapshot: DashboardSnapshot;
}) {
  const { data } = snapshot;
  const tableName = (id: string | null) =>
    data.tables?.find((t) => t.id === id)?.label || 'Mesa no disponible';
  const groups: {
    id: string;
    title: string;
    icon: LucideIcon;
    tab: Tab;
    empty: string;
    items: Activity[];
    source: DashboardSource;
  }[] = [
    {
      id: 'waiting',
      icon: Clock3,
      source: 'tables',
      title: 'Mesas sin atender',
      tab: 'floor',
      empty: 'No hay mesas con estado sin atender.',
      items: (data.tables || [])
        .filter((t) => t.status === 'waiting')
        .map((t) => ({
          id: t.id,
          title: t.label,
          detail: 'Revisar atención de la mesa',
        })),
    },
    {
      id: 'ready',
      icon: ChefHat,
      source: 'orders',
      title: 'Listos para entregar',
      tab: 'orders',
      empty: 'No hay pedidos listos por entregar.',
      items: (data.orders || [])
        .filter((o) => o.status === 'ready')
        .map((o) => ({ id: o.id, title: o.tableLabel, detail: o.item })),
    },
    {
      id: 'confirmed',
      icon: CalendarDays,
      source: 'reservations',
      title: 'Reservas por recibir',
      tab: 'reservations',
      empty: 'No hay reservas confirmadas por recibir.',
      items: (data.reservations || [])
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
      icon: Bell,
      source: 'events',
      title: 'Alertas por revisar',
      tab: 'alerts',
      empty: 'Sin alertas pendientes en los últimos 100 eventos.',
      items: (data.events || [])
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
        <h2 id="activity-title">
          <ActivityIcon aria-hidden /> Pendientes operativos
        </h2>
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
            <h3 id={'activity-' + group.id}>
              <group.icon aria-hidden /> {group.title}
            </h3>
            {snapshot.errors[group.source] && (
              <p className="metric-warning">
                No se pudo consultar este grupo: {snapshot.errors[group.source]}
              </p>
            )}
            {snapshot.updatedAt[group.source] && (
              <p className="activity-updated">
                {!snapshot.online || snapshot.errors[group.source]
                  ? 'Datos anteriores · '
                  : 'Última consulta · '}
                <time dateTime={snapshot.updatedAt[group.source]}>
                  {dateTime(snapshot.updatedAt[group.source]!)}
                </time>{' '}
                · CDMX
              </p>
            )}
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
              <p className="activity-empty">
                {!snapshot.updatedAt[group.source]
                  ? snapshot.loading
                    ? 'Consultando pendientes…'
                    : 'Pendientes no disponibles; no equivale a una lista vacía.'
                  : group.empty}
              </p>
            )}
            <button
              className="summary-link"
              onClick={() => c.navigate(group.tab)}
            >
              Ver sección completa: {group.title.toLowerCase()}{' '}
              <ArrowRight aria-hidden />
            </button>
          </section>
        ))}
      </div>
    </section>
  );
}
