import Link from "next/link";
import { routes } from "@/config/routes";
import type { SubmitAuth } from "../types/auth-action";
import { AuthForm } from "./AuthForm";

export function LoginScreen({ configured, expired, submitAction }: {
  configured: boolean; expired: boolean; submitAction: SubmitAuth;
}) {
  return (
    <main className="space-y-4 text-stone-950">
      <h1>Iniciar sesión</h1>
      <p>{configured ? "Acceso local para la cuenta ficticia de demostración."
        : "La autenticación de clientes todavía no está configurada. Usa datos ficticios para probar el formulario."}</p>
      {expired && <p role="status">La sesión de demostración caducó. Vuelve a iniciar sesión.</p>}
      <AuthForm mode="login" submitAction={submitAction} />
      <p><Link href={routes.register}>Crear una cuenta</Link></p>
    </main>
  );
}
