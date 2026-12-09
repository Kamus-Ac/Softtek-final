import type { Metadata } from 'next';
import { ManagementApp } from '@/features/workspace/components/ManagementApp';

export const metadata: Metadata = { title: 'Iniciar sesión · Zomak' };

export default function LoginPage() {
  return <ManagementApp entry="login" />;
}
