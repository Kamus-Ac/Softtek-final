import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/inter';
import { appearanceScript } from '@/lib/appearance';
import '@/styles/tailwind.css';
import '@/styles/globals.css';
import '@/styles/workspace.css';
import '@/styles/dashboard.css';
import '@/styles/floor.css';
import '@/styles/floor-operations.css';
import '@/styles/table-details.css';
import '@/styles/orders.css';
import '@/styles/kitchen.css';
import '@/styles/production.css';
import '@/styles/reservations.css';
import '@/styles/reports.css';
import '@/styles/feedback.css';
import '@/styles/landing.css';
export const metadata: Metadata = {
  title: 'Gestión · Zomak',
  manifest: '/manifest.webmanifest',
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: appearanceScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
