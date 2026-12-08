import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Reservation } from '@/types/domain';
import { calendarDays, dayLabel, moveMonth, reservationTime } from '../agenda';

const weekdays = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];
const monthFormatter = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});
const movement: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

export function ReservationCalendar({
  month,
  selected,
  today,
  reservations,
  changeMonth,
  selectDay,
}: {
  month: string;
  selected: string;
  today: string;
  reservations: Map<string, Reservation[]>;
  changeMonth: (month: string) => void;
  selectDay: (day: string) => void;
}) {
  const days = calendarDays(month);
  const [focusedDay, setFocusedDay] = useState('');
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const tabDay =
    (days.includes(focusedDay) && focusedDay) ||
    [selected, today].find((day) => day.startsWith(month)) ||
    month + '-01';
  const browse = (offset: number) => {
    setFocusedDay('');
    changeMonth(moveMonth(month, offset));
  };
  return (
    <section
      aria-label="Calendario de reservas"
      className="reservation-calendar"
    >
      <div className="calendar-toolbar">
        <div>
          <h3 aria-live="polite">
            {monthFormatter.format(new Date(month + '-01T12:00:00Z'))}
          </h3>
          <span>Hora de Ciudad de México</span>
        </div>
        <div className="actions">
          <button
            type="button"
            className="header-control"
            onClick={() => {
              setFocusedDay('');
              selectDay(today);
            }}
          >
            Hoy (CDMX)
          </button>
          <button
            type="button"
            className="header-control calendar-arrow"
            aria-label="Mes anterior"
            onClick={() => browse(-1)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className="header-control calendar-arrow"
            aria-label="Mes siguiente"
            onClick={() => browse(1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <div className="calendar-weekdays" aria-hidden>
        {weekdays.map((day) => (
          <span key={day}>{day.slice(0, 3)}</span>
        ))}
      </div>
      <div className="calendar-days">
        {days.map((day, index) => {
          const rows = reservations.get(day) || [];
          return (
            <button
              type="button"
              key={day}
              ref={(element) => {
                if (element) buttons.current.set(day, element);
                else buttons.current.delete(day);
              }}
              className="calendar-day"
              data-outside={!day.startsWith(month)}
              aria-label={
                dayLabel(day) +
                ', ' +
                rows.length +
                (rows.length === 1 ? ' reserva' : ' reservas')
              }
              aria-pressed={selected === day}
              aria-current={today === day ? 'date' : undefined}
              tabIndex={day === tabDay ? 0 : -1}
              onFocus={() => setFocusedDay(day)}
              onClick={() => selectDay(day)}
              onKeyDown={(event) => {
                const offset = movement[event.key];
                if (offset === undefined) return;
                event.preventDefault();
                buttons.current.get(days[index + offset])?.focus();
              }}
            >
              <span className="calendar-day-heading">
                <span className="calendar-day-number">
                  {Number(day.slice(-2))}
                </span>
                {!!rows.length && (
                  <span className="calendar-day-count">{rows.length}</span>
                )}
              </span>
              <span className="calendar-events" aria-hidden>
                {rows.slice(0, 2).map((row) => (
                  <span
                    className="calendar-event"
                    key={row.id}
                    data-status={row.status}
                  >
                    {reservationTime(row.startsAt)} <span>{row.name}</span>
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
