import type { Metadata } from 'next';
import { AccountScreen } from '@/features/account/components/AccountScreen';
export const metadata: Metadata = {
  title: 'Mi cuenta',
  robots: { index: false, follow: false },
};
export default function Account() {
  return <AccountScreen />;
}
