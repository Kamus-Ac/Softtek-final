import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CustomerSession } from '@/features/auth/components/CustomerSession';
import { PublicChrome } from '@/components/layout/PublicChrome';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/inter';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Descubre restaurantes - Zomak',
    template: '%s - Zomak',
  },
  description: 'Consulta el menú y reserva tu mesa.',
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <CustomerSession>
          <PublicChrome>{children}</PublicChrome>
        </CustomerSession>
      </body>
    </html>
  );
}
