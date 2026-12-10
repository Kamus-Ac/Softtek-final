'use client';
import type { ReactNode } from 'react';
import { PublicHeader } from '@/components/layout/PublicHeader';

export function PublicChrome({ children }: { children: ReactNode }) {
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
