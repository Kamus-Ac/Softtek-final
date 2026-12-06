import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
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
export const metadata: Metadata = {
  title: 'Gestión · Restaurant Platform',
  manifest: '/manifest.webmanifest',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#235638' };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
