import type { Reservation } from '@/types/domain';

export const shifts = [
  { id: '', label: 'Todos los turnos' },
  { id: 'morning', label: 'Mañana · 00:00–11:59' },
  { id: 'afternoon', label: 'Tarde · 12:00–17:59' },
  { id: 'evening', label: 'Noche · 18:00–23:59' },
] as const;
export type AgendaFilters = {
  date: string;
  shift: string;
  status: string;
  query: string;
};
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hourFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Mexico_City',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const clean = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');
const epoch = (value: string) =>
  Number.isFinite(Date.parse(value)) ? Date.parse(value) : Infinity;
export function reservationDay(value: string) {
  return Number.isFinite(Date.parse(value))
    ? dateFormat.format(new Date(value))
    : '';
}
export function reservationTime(value: string | null | undefined) {
  return value && Number.isFinite(Date.parse(value))
    ? hourFormat.format(new Date(value))
    : 'Sin hora registrada';
}
export function reservationShift(value: string) {
  const time = reservationTime(value);
  if (time === 'Sin hora registrada') return '';
  return time < '12:00' ? 'morning' : time < '18:00' ? 'afternoon' : 'evening';
}
export function agenda(rows: Reservation[], filters: AgendaFilters) {
  const query = clean(filters.query.trim());
  const sorted = rows
    .filter(
      (row) =>
        (!filters.date || reservationDay(row.startsAt) === filters.date) &&
        (!filters.shift || reservationShift(row.startsAt) === filters.shift) &&
        (!filters.status || row.status === filters.status) &&
        (!query ||
          clean(
            [row.name, row.email, row.tableLabel, row.id].join(' '),
          ).includes(query)),
    )
    .sort(
      (a, b) =>
        epoch(a.startsAt) - epoch(b.startsAt) || a.id.localeCompare(b.id),
    );
  const groups = new Map<string, Reservation[]>();
  for (const row of sorted) {
    const day = reservationDay(row.startsAt);
    const group = groups.get(day) || [];
    group.push(row);
    groups.set(day, group);
  }
  return [...groups].map(([date, reservations]) => ({ date, reservations }));
}
export function dayLabel(date: string) {
  return date
    ? new Intl.DateTimeFormat('es-MX', {
        timeZone: 'UTC',
        dateStyle: 'full',
      }).format(new Date(date + 'T12:00:00Z'))
    : 'Fecha desconocida';
}

export function moveMonth(month: string, offset: number) {
  const date = new Date(month + '-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function calendarDays(month: string) {
  const first = new Date(month + '-01T12:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const weeks = Math.max(5, Math.ceil((offset + last.getUTCDate()) / 7));
  return Array.from({ length: 7 * weeks }, (_, index) => {
    const date = new Date(first);
    date.setUTCDate(index + 1 - offset);
    return date.toISOString().slice(0, 10);
  });
}
