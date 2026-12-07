'use client';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { PublicHeader } from '@/components/layout/PublicHeader';

/** La landing de negocios (/business) trae su propio encabezado y ocupa todo el ancho. */
export function PublicChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/business' || pathname?.startsWith('/business/')) {
    return <>{children}</>;
  }
  return (
    <>
      <PublicHeader />
      <main className="public-main">{children}</main>
      <footer className="public-footer">
        Beta · Reservas de prueba · Horario de Ciudad de México
      </footer>
    </>
  );
}
