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
import { dateTime, localDate } from '@/lib/format';
import {
  reservationDay,
  reservationTime,
} from '@/features/reservations/agenda';
import { hasPreparationsToServe } from '@/features/orders/order-status';
import { LoadingState, Notice } from '@/components/ui/Feedback';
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
  const partial = Object.keys(snapshot.errors).length > 0;
  const today = localDate();
  const confirmed = (data.reservations ?? []).filter(
    (r) => r.status === 'confirmed',
  );
  const earlierReservations = confirmed.filter(
    (r) => reservationDay(r.startsAt) < today,
  ).length;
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
    tone: 'danger' | 'success' | 'primary';
    note?: string;
  }[] = [
    {
      id: 'waiting',
      icon: Clock3,
      source: 'tables',
      title: 'Mesas sin atender',
      tone: 'danger',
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
      id: 'attention',
      icon: Bell,
      source: 'events',
      title: 'Alertas por revisar',
      tone: 'danger',
      tab: 'alerts',
      empty: 'Sin alertas por revisar en los últimos 100 eventos.',
      items: (data.events || [])
        .filter((e) => e.eventType === 'table_unattended' && !e.acknowledgedAt)
        .map((e) => ({
          id: e.id,
          title: tableName(e.tableId),
          detail: 'Sin atender · ' + dateTime(e.occurredAt),
        })),
    },
    {
      id: 'ready',
      icon: ChefHat,
      source: 'orders',
      title: 'Listos para entregar',
      tone: 'success',
      tab: 'orders',
      empty: 'No hay pedidos listos por entregar.',
      items: (data.orders || []).filter(hasPreparationsToServe).map((o) => ({
        id: o.id,
        title: o.tableLabel,
        detail:
          o.status === 'ready'
            ? o.item
            : (o.production?.ready ?? 0) + ' unidades listas · ' + o.item,
      })),
    },
    {
      id: 'confirmed',
      icon: CalendarDays,
      source: 'reservations',
      title: 'Reservas por recibir',
      tone: 'primary',
      tab: 'reservations',
      empty: 'No hay reservas confirmadas próximas.',
      note: earlierReservations
        ? earlierReservations +
          (earlierReservations === 1
            ? ' reserva de un día anterior sigue confirmada.'
            : ' reservas de días anteriores siguen confirmadas.')
        : undefined,
      items: confirmed
        .filter((r) => reservationDay(r.startsAt) >= today)
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
        .map((r) => ({
          id: r.id,
          title: r.name + ' · ' + r.tableLabel,
          detail:
            (reservationDay(r.startsAt) === today
              ? 'Hoy · ' + reservationTime(r.startsAt)
              : dateTime(r.startsAt)) +
            ' · ' +
            r.guests +
            ' personas',
        })),
    },
  ];
  return (
    <section aria-labelledby="activity-title">
      <div className="activity-heading">
        <h2 id="activity-title">
          <ActivityIcon aria-hidden /> Actividad del restaurante
        </h2>
      </div>
      <div className="activity-grid">
        {groups.map((group) => (
          <section
            className="activity-group"
            key={group.id}
            aria-labelledby={'activity-' + group.id}
          >
            <div className="activity-group-heading">
              <h3 id={'activity-' + group.id}>
                <group.icon aria-hidden /> {group.title}
              </h3>
              {snapshot.online &&
                snapshot.updatedAt[group.source] &&
                !snapshot.errors[group.source] &&
                group.items.length > 0 && (
                  <span className="activity-count" data-tone={group.tone}>
                    {group.items.length}
                    <span className="sr-only"> registros</span>
                  </span>
                )}
            </div>
            {snapshot.errors[group.source] && (
              <Notice
                tone="warning"
                title={'No se pudo consultar: ' + group.title.toLowerCase()}
              >
                {snapshot.errors[group.source]}
              </Notice>
            )}
            {snapshot.updatedAt[group.source] &&
              (!snapshot.online || partial) && (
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
                      <span className="activity-item-text">
                        <strong>{item.title}</strong>
                        <span>{item.detail}</span>
                      </span>
                      <ArrowRight aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : !snapshot.updatedAt[group.source] && snapshot.loading ? (
              <LoadingState
                title={'Consultando ' + group.title.toLowerCase()}
                shape="list"
              />
            ) : (
              <p className="activity-empty">
                {!snapshot.updatedAt[group.source]
                  ? 'No se pudo consultar la actividad. Usa Actualizar resumen para intentar recuperar este grupo.'
                  : group.empty}
              </p>
            )}
            {group.note && <p className="activity-empty">{group.note}</p>}
            <button
              className="summary-link"
              onClick={() => c.navigate(group.tab)}
            >
              Ver en{' '}
              {group.tab === 'floor'
                ? 'Mesas'
                : group.tab === 'orders'
                  ? 'Pedidos'
                  : group.tab === 'reservations'
                    ? 'Reservas'
                    : 'Alertas'}{' '}
              <ArrowRight aria-hidden />
            </button>
          </section>
        ))}
      </div>
    </section>
  );
}
