import { signOutCustomer } from "../actions/customer-auth";

export function SignOutForm() {
  return <form action={signOutCustomer}>
    <button type="submit" className="rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">
      Cerrar sesión
    </button>
  </form>;
}
