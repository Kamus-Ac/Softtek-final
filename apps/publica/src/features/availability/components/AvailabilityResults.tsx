import { dataServices } from "@/lib/data-services";
import { queryAvailability } from "../services/query-availability";
import type { AvailabilityQuery } from "../types/availability";
import { formatCalendarDate } from "../utils/availability-date";
import { AvailabilitySlotPicker } from "./AvailabilitySlotPicker";

export async function AvailabilityResults({ query, timeZone, now, restaurantName }: {
  query: AvailabilityQuery;
  timeZone: string;
  now: number;
  restaurantName: string;
}) {
  const outcome = await queryAvailability(dataServices.availability, query, timeZone, now);
  if (outcome.status === "error") {
    console.error("Falló la consulta de disponibilidad.", { restaurantId: query.restaurantId, cause: outcome.cause });
    return <p role="alert">No pudimos consultar los horarios. Vuelve a intentar en unos momentos.</p>;
  }
  if (outcome.status === "incompatible") {
    console.warn("Respuesta de disponibilidad incompatible.", { restaurantId: query.restaurantId });
    return <p role="alert">El servicio no devolvió datos compatibles para esta consulta. Vuelve a intentar más tarde.</p>;
  }

  const { options } = outcome;
  const { date, partySize } = options.query;
  return (
    <section aria-labelledby="availability-result-heading" className="space-y-3">
      <h2 id="availability-result-heading" className="text-xl font-semibold">Horarios de demostración</h2>
      <p>
        <time dateTime={date}>{formatCalendarDate(date)}</time> · {partySize} {partySize === 1 ? "persona" : "personas"}
      </p>
      {options.slots.length === 0 ? (
        <p role="status">La consulta simulada no devolvió horarios para esta fecha y número de personas.</p>
      ) : (
        <AvailabilitySlotPicker restaurantName={restaurantName} options={options}
          key={JSON.stringify([options.timeZone, options.slots.map(({ key, startsAt }) => [key, startsAt])])} />
      )}
    </section>
  );
}
