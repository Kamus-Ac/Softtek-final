import Link from "next/link";
import { routes } from "@/config/routes";
import type { ProfileResult } from "../services/customer-profile";
import { ProfileForm } from "./ProfileForm";

export function ProfileScreen({ result }: { result: ProfileResult }) {
  return (
    <main className="space-y-5 text-stone-950">
      <h1>Perfil</h1>
      {result.status === "available" ? (
        <>
          <p>Sesión de la cuenta ficticia de demostración.</p>
          <section aria-labelledby="profile-details" className="space-y-3 rounded-xl border border-stone-300 bg-stone-50 p-4">
            <h2 id="profile-details" className="text-xl font-semibold">Datos del perfil</h2>
            <dl className="space-y-2">
              <div><dt className="font-medium">Nombre</dt><dd className="wrap-anywhere">{result.profile.fullName}</dd></div>
              <div><dt className="font-medium">Correo electrónico</dt><dd className="wrap-anywhere">{result.profile.email}</dd></div>
              {result.profile.phone && <div><dt className="font-medium">Teléfono</dt><dd>{result.profile.phone}</dd></div>}
            </dl>
          </section>
          <ProfileForm profile={{ fullName: result.profile.fullName, phone: result.profile.phone }} />
        </>
      ) : <p role="alert">No pudimos obtener un perfil válido para esta cuenta.</p>}
      <Link href={routes.myReservations} prefetch={false}>Consultar mis reservas</Link>
    </main>
  );
}
