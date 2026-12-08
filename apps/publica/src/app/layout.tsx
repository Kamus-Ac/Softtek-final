import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CustomerSession } from '@/features/auth/components/CustomerSession';
import { PublicChrome } from '@/components/layout/PublicChrome';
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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* App Router: el layout raíz aplica la fuente a todas las páginas; la regla es para pages/_document. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,100..1000;1,9..40,100..1000&family=Epilogue:ital,wght@0,100..900;1,100..900&family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap" rel="stylesheet"/>
      </head>
      <body>
        <CustomerSession>
          <PublicChrome>{children}</PublicChrome>
        </CustomerSession>
      </body>
    </html>
  );
}
