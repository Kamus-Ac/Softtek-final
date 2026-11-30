import Link from "next/link";
import type { ReactNode } from "react";
import { routes } from "@/config/routes";

export function AccountNavigation({ sessionAction, current }: {
  sessionAction: ReactNode;
  current: typeof routes.profile | typeof routes.myReservations;
}) {
  return (
    <nav aria-label="Navegación de cuenta">
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        <li><Link href={routes.profile} prefetch={false} aria-current={current === routes.profile ? "page" : undefined}>Perfil</Link></li>
        <li><Link href={routes.myReservations} prefetch={false} aria-current={current === routes.myReservations ? "page" : undefined}>Mis reservas</Link></li>
        <li><Link href={routes.home}>Ir al inicio</Link></li>
        {sessionAction && <li>{sessionAction}</li>}
      </ul>
    </nav>
  );
}
