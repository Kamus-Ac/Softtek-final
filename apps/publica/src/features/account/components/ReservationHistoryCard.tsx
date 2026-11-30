import Link from "next/link";
import { routes } from "@/config/routes";
import { formatCalendarDate } from "@/features/availability/utils/availability-date";
import type { CustomerReservation } from "../services/customer-reservations";

const statuses = {
  confirmed: { label: "Confirmada", style: "bg-emerald-100 text-emerald-950" },
  pending: { label: "Pendiente", style: "bg-amber-100 text-amber-950" },
  cancelled: { label: "Cancelada", style: "bg-stone-200 text-stone-950" },
};

export function ReservationHistoryCard({ reservation }: { reservation: CustomerReservation }) {
  const { restaurantName, restaurantSlug, status, local, startsAt, partySize, reference } = reservation;
  const { label, style } = statuses[status];
  return (
    <article className="h-full min-w-0 space-y-3 rounded-xl border border-stone-300 bg-white p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="wrap-anywhere text-lg font-semibold">{restaurantName ?? "Restaurante no disponible"}</h3>
        <span className={`rounded-md px-2 py-1 text-sm font-medium ${style}`}>{label}</span>
      </header>
      <dl className="space-y-2">
        {local ? (
          <>
            <div><dt className="font-medium">Fecha local</dt><dd><time dateTime={local.date}>{formatCalendarDate(local.date)}</time></dd></div>
            <div><dt className="font-medium">Horario</dt><dd>
              <time dateTime={startsAt}>{local.time}</time> <span className="wrap-anywhere text-sm text-stone-700">({local.timeZone})</span>
            </dd></div>
          </>
        ) : <div><dt className="font-medium">Fecha y hora locales</dt><dd>Zona horaria no disponible.</dd></div>}
        <div><dt className="font-medium">Personas</dt><dd>{partySize}</dd></div>
        <div><dt className="font-medium">Referencia</dt><dd className="wrap-anywhere">{reference ?? "Referencia no disponible"}</dd></div>
      </dl>
      {restaurantSlug
        ? <Link href={routes.restaurant(restaurantSlug)} className="inline-flex min-h-11 items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2">
          Ver ficha de {restaurantName}
        </Link>
        : <p className="text-sm text-stone-700">Ficha pública no disponible.</p>}
    </article>
  );
}
