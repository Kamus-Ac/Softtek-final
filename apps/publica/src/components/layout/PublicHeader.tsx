'use client';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  CalendarDays,
  EllipsisVertical,
  ExternalLink,
  LogIn,
  Utensils,
} from 'lucide-react';
import { useCustomer } from '@/features/auth/components/CustomerSession';

export function PublicHeader() {
  const { session, ready } = useCustomer();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !ref.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  // Cierra el menú al navegar.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }
  return (
    <header className="public-header">
      <div className="go-menu" ref={ref}>
        <button
          type="button"
          className="go-menu-button"
          aria-label="Menú"
          aria-expanded={open}
          aria-controls="public-menu"
          onClick={() => setOpen((value) => !value)}
        >
          <EllipsisVertical size={24} aria-hidden />
        </button>
        <nav id="public-menu" hidden={!open}>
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
          <Link href="/business">
            <Briefcase size={16} aria-hidden /> Zomak para negocios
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
      </div>
      <Link href="/" className="logo" aria-label="Zomak GO, inicio">
        <Image
          src="/zomak-black.svg"
          alt=""
          width={78}
          height={20}
          unoptimized
        />
        <span aria-hidden>GO</span>
      </Link>
      {ready && pathname !== '/cuenta' ? (
        session ? (
          <Link
            href="/cuenta"
            className="go-account-link"
            aria-label="Mi cuenta"
          >
            <span className="go-avatar" aria-hidden>
              {session.user.name.trim().charAt(0).toUpperCase() || '?'}
            </span>
            <span className="go-account-name" aria-hidden>
              {session.user.name.trim().split(/\s+/)[0]}
            </span>
          </Link>
        ) : (
          <Link
            href={
              '/cuenta' +
              (pathname && pathname !== '/'
                ? '?volver=' + encodeURIComponent(pathname)
                : '')
            }
            className="go-account-link is-guest"
          >
            <LogIn size={16} aria-hidden /> Iniciar sesión
          </Link>
        )
      ) : null}
    </header>
  );
}
