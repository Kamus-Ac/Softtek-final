'use client';
import Link from 'next/link';
import { useCustomer } from '@/features/auth/components/CustomerSession';

export function PublicHeader() {
  const { session } = useCustomer();
  return (
    <header className="public-header">
      <Link href="/" className="logo">
        Restaurant Platform
      </Link>
      <nav>
        <Link href="/">Restaurantes</Link>
        <Link href="/cuenta">
          {session ? 'Mis reservas' : 'Entrar o registrarme'}
        </Link>
        <a
          href={
            process.env.NEXT_PUBLIC_GESTION_ORIGIN || 'http://127.0.0.1:5174'
          }
          target="_blank"
          rel="noopener"
        >
          Gestionar restaurante
        </a>
      </nav>
    </header>
  );
}
