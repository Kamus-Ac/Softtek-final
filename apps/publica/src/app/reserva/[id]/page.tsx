import type { Metadata } from 'next';
import { ConfirmationScreen } from '@/features/reservations/components/ConfirmationScreen';
export const metadata: Metadata = {
  title: 'Tu reserva',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default async function Confirmation({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <ConfirmationScreen
      id={(await params).id}
      token={(await searchParams).token || ''}
    />
  );
}
