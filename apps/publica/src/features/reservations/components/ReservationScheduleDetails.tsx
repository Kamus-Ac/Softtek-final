import { formatCalendarDate } from "@/features/availability/utils/availability-date";
import type { ReservationSchedule } from "../types/reservation";

export function ReservationScheduleDetails({ schedule }: { schedule: ReservationSchedule }) {
  const { restaurantName, date, localDate, partySize, timeZone, label, startsAt } = schedule;
  return (
    <dl className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
      <div><dt className="font-medium">Restaurante</dt><dd>{restaurantName}</dd></div>
      <div><dt className="font-medium">Fecha de consulta</dt><dd><time dateTime={date}>{formatCalendarDate(date)}</time></dd></div>
      {date !== localDate && (
        <div><dt className="font-medium">Fecha del horario</dt><dd><time dateTime={localDate}>{formatCalendarDate(localDate)}</time></dd></div>
      )}
      <div><dt className="font-medium">Personas</dt><dd>{partySize}</dd></div>
      <div><dt className="font-medium">Horario</dt><dd><time dateTime={startsAt}>{label}</time></dd></div>
      <div><dt className="font-medium">Zona horaria</dt><dd className="wrap-anywhere">{timeZone}</dd></div>
    </dl>
  );
}
