import Link from "next/link";
import { routes } from "@/config/routes";
import type { DemoReceipt } from "../utils/demo-receipt";
import { ReservationScheduleDetails } from "./ReservationScheduleDetails";

export function BookingConfirmationScreen({ result }: {
  result: { status: "confirmed"; receipt: DemoReceipt } | { status: "absent" | "invalid" | "expired" };
}) {
  const messages = {
    absent: "Todavía no hay un comprobante de demostración en este navegador.",
    invalid: "El comprobante de demostración es incompatible o no se pudo verificar.",
    expired: "El comprobante de demostración caducó.",
  };
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-8 text-stone-950 sm:px-6">
      <h1>Confirmación de reserva</h1>
      {result.status === "confirmed" ? (
        <section className="space-y-4 rounded-xl border border-stone-300 bg-stone-50 p-4 sm:p-6">
          <h2 className="text-xl font-semibold text-emerald-900">Reserva simulada confirmada</h2>
          <p>Comprobante de demostración</p>
          <p className="wrap-anywhere font-mono" aria-label="Referencia de demostración">{result.receipt.reference}</p>
          <ReservationScheduleDetails schedule={result.receipt} />
        </section>
      ) : <p>{messages[result.status]}</p>}
      <Link href={routes.restaurants}>Volver al directorio</Link>
    </main>
  );
}
