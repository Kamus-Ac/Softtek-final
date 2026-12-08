import type { Metadata } from 'next';
import { ConfirmationScreen } from '@/features/reservations/components/ConfirmationScreen';
export const metadata: Metadata = {
  title: 'Tu reserva',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default async function Confirmation({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ConfirmationScreen id={(await params).id} />;
}
