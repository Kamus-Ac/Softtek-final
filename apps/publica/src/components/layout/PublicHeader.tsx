'use client';
import Image from 'next/image';
import Link from 'next/link';
import { CalendarDays, ExternalLink, LogIn, Utensils } from 'lucide-react';
import { useCustomer } from '@/features/auth/components/CustomerSession';

export function PublicHeader() {
  const { session } = useCustomer();
  return (
    <header className="public-header">
      <Link href="/" className="logo">
        <Image
          src="/zomak-black.svg"
          alt="Zomak"
          width={121}
          height={31}
          unoptimized
        />
      </Link>
      <nav>
        <Link href="/">
          <Utensils size={16} aria-hidden /> Restaurantes
        </Link>
        <Link href="/cuenta">
          {session ? (
            <CalendarDays size={16} aria-hidden />
          ) : (
            <LogIn size={16} aria-hidden />
          )}
          {session ? 'Mis reservas' : 'Entrar o registrarme'}
        </Link>
        <a
          href={
            process.env.NEXT_PUBLIC_GESTION_ORIGIN || 'http://127.0.0.1:5174'
          }
          target="_blank"
          rel="noopener"
        >
          <ExternalLink size={16} aria-hidden /> Gestionar restaurante
        </a>
      </nav>
    </header>
  );
}
