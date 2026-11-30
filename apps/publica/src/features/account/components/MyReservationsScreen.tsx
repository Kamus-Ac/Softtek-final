import Link from "next/link";
import { routes } from "@/config/routes";
import { reservationTabs, type CustomerReservationsResult, type ReservationTab } from "../services/customer-reservations";
import { ReservationHistoryCard } from "./ReservationHistoryCard";

export function MyReservationsScreen({ tab, result }: { tab: ReservationTab; result: CustomerReservationsResult }) {
  const category = reservationTabs.find(({ id }) => id === tab)!;
  return (
    <main className="space-y-5 text-stone-950">
      <h1>Mis reservas</h1>
      <p>Estas reservaciones son ficticias. El historial de reservaciones se incorporará con datos de la cuenta cuando se integre el servicio real.</p>
      <nav aria-label="Categorías de reservaciones">
        <ul className="flex flex-wrap gap-2">
          {reservationTabs.map(({ id, label }) => (
            <li key={id}><Link href={id === "proximas" ? routes.myReservations : `${routes.myReservations}?tab=${id}`}
              prefetch={false} aria-current={id === tab ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-md border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 ${id === tab
                ? "border-emerald-900 bg-emerald-900 font-semibold text-white" : "border-stone-400"}`}>{label}</Link></li>
          ))}
        </ul>
      </nav>
      <section aria-labelledby="reservation-category" className="space-y-3">
        <h2 id="reservation-category" className="text-xl font-semibold">{category.label}</h2>
        {result.status === "ready" ? (
          result.entries.length ? (
            <ul className="grid gap-4 sm:grid-cols-2">
              {result.entries.map((reservation) => <li key={reservation.id}><ReservationHistoryCard reservation={reservation} /></li>)}
            </ul>
          ) : <p>{result.total === 0 ? "Todavía no tienes reservaciones."
            : tab === "proximas" ? "No tienes próximas reservaciones." : "Todavía no hay reservaciones en el historial."}</p>
        ) : <p role="alert">{result.status === "incompatible"
          ? "No se pudo comprobar que las reservaciones correspondan a esta cuenta."
          : "El servicio de reservaciones no está disponible. Intenta de nuevo más tarde."}</p>}
      </section>
      <Link href={routes.restaurants}>Buscar restaurantes</Link>
    </main>
  );
}
