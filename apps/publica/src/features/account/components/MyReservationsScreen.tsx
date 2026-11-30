import Link from "next/link";
import { routes } from "@/config/routes";

export function MyReservationsScreen() {
  return (
    <main className="space-y-3">
      <h1>Mis reservas</h1>
      <p>Tienes una sesión de demostración. El historial de reservaciones se incorporará en una fase posterior.</p>
      <Link href={routes.restaurants}>Buscar restaurantes</Link>
    </main>
  );
}
