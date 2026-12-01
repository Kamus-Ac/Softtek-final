import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CustomerSession } from '@/features/auth/components/CustomerSession';
import { PublicHeader } from '@/components/layout/PublicHeader';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Descubre restaurantes · Restaurant Platform',
    template: '%s · Restaurant Platform',
  },
  description: 'Consulta el menú y reserva tu mesa.',
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <CustomerSession>
          <PublicHeader />
          <main className="public-main">{children}</main>
          <footer className="public-footer">
            Beta local · Reservas de prueba · Horario de Ciudad de México
          </footer>
        </CustomerSession>
      </body>
    </html>
  );
}
