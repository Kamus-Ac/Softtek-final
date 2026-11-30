import Link from "next/link";
import { routes } from "@/config/routes";
import { getCurrentCustomerSession } from "../services/request-auth";
import { SignOutForm } from "./SignOutForm";

export async function PublicAccountLinks() {
  const result = await getCurrentCustomerSession();
  return result.status === "active" ? (
    <>
      <li><Link href={routes.profile} prefetch={false}>Mi perfil</Link></li>
      <li><Link href={routes.myReservations} prefetch={false}>Mis reservaciones</Link></li>
      <li><SignOutForm /></li>
    </>
  ) : (
    <>
      <li><Link href={routes.login}>Iniciar sesión</Link></li>
      <li><Link href={routes.register}>Registrarse</Link></li>
    </>
  );
}
