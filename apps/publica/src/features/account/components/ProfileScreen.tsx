import Link from "next/link";
import { routes } from "@/config/routes";
import type { CustomerProfile } from "../types/customer-profile";

export function ProfileScreen({ customer }: { customer: CustomerProfile }) {
  return (
    <main className="space-y-3">
      <h1>Perfil</h1>
      <p>Sesión de la cuenta ficticia de demostración.</p>
      <dl className="space-y-2">
        <div><dt className="font-medium">Nombre</dt><dd>{customer.fullName}</dd></div>
        <div><dt className="font-medium">Correo electrónico</dt><dd className="wrap-anywhere">{customer.email}</dd></div>
      </dl>
      <Link href={routes.myReservations}>Consultar mis reservas</Link>
    </main>
  );
}
