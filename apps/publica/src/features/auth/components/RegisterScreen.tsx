import Link from "next/link";
import { routes } from "@/config/routes";
import { registerCustomer } from "../actions/customer-auth";
import { AuthForm } from "./AuthForm";

export function RegisterScreen() {
  return (
    <main className="space-y-4 text-stone-950">
      <h1>Registro</h1>
      <p>Prueba el formulario con datos ficticios. La creación de cuentas está pendiente.</p>
      <AuthForm mode="register" submitAction={registerCustomer} />
      <Link href={routes.login}>Ir a iniciar sesión</Link>
    </main>
  );
}
