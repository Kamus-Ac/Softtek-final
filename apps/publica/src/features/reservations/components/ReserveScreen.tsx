import { Suspense } from "react";
import { routes } from "@/config/routes";
import { AvailabilityResults } from "@/features/availability/components/AvailabilityResults";
import { AvailabilitySearchForm } from "@/features/availability/components/AvailabilitySearchForm";
import { AvailabilitySearchSession } from "@/features/availability/components/AvailabilitySearchSession";
import { formatLocalDate, getLocalDateFormatter } from "@/features/availability/utils/availability-date";
import { readAvailabilitySearch, type AvailabilitySearchParams } from "@/features/availability/utils/availability-params";
import type { RestaurantDetail } from "@/features/restaurants/types/restaurant";
import { submitDemoReservation } from "../actions/submit-demo-reservation";
import { ReservationJourney } from "./ReservationJourney";
import type { ReservationContact } from "../types/reservation";

export function ReserveScreen({ restaurant, params, now, prefill }: {
  restaurant: RestaurantDetail;
  params: AvailabilitySearchParams;
  now: number;
  prefill?: ReservationContact;
}) {
  const { id, name, slug, timeZone } = restaurant;
  const dateFormatter = getLocalDateFormatter(timeZone);
  const today = dateFormatter ? formatLocalDate(now, dateFormatter) : null;
  const search = today ? readAvailabilitySearch(params, today) : null;

  return (
    <main className="space-y-6 text-stone-950">
      <header className="space-y-2">
        <h1>Reservar una mesa</h1>
        <p className="text-lg font-semibold">{name}</p>
        {dateFormatter && <p className="wrap-anywhere">Zona horaria del restaurante <bdi>{timeZone}</bdi></p>}
        <p>Consulta horarios reservables simulados para una fecha y un número de personas.</p>
      </header>
      {today && search ? (
        <AvailabilitySearchSession fields={search.fields}
          key={JSON.stringify([id, today, search.status, search.fields])}
          form={<AvailabilitySearchForm action={routes.reserve(slug)} today={today} search={search} />}>
          {search.status === "invalid" && <p role="alert">Corrige los campos indicados para consultar disponibilidad.</p>}
          {search.status === "valid" && (
            <Suspense fallback={<p role="status">Consultando disponibilidad…</p>}>
              <AvailabilityResults query={{ restaurantId: id, ...search.criteria }} timeZone={timeZone}
                now={now} renderSlots={(options) => (
                  <ReservationJourney options={options} restaurantName={name} submitAction={submitDemoReservation.bind(null, slug)}
                    key={prefill ? "profile-contact" : "guest-contact"} prefill={prefill} />
                )} />
            </Suspense>
          )}
        </AvailabilitySearchSession>
      ) : <p role="alert">No pudimos determinar la zona horaria del restaurante. Intenta más tarde.</p>}
    </main>
  );
}
