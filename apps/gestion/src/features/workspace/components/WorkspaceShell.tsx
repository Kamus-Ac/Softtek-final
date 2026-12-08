'use client';

import Image from 'next/image';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChefHat,
  ExternalLink,
  LayoutDashboard,
  LayoutGrid,
  LayoutTemplate,
  LogOut,
  Mail,
  Menu,
  Radio,
  ReceiptText,
  ScanLine,
  Settings,
  UsersRound,
  Volume2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { labels, tabsFor } from '@/config/navigation';
import type { Tab } from '@/types/domain';
import type { Workspace } from '../hooks/use-workspace';

const sectionIcons: Record<Tab, LucideIcon> = {
  restaurants: Building2,
  dashboard: LayoutDashboard,
  floor: LayoutGrid,
  orders: ReceiptText,
  kitchen: ChefHat,
  reservations: CalendarDays,
  alerts: Bell,
  products: BookOpen,
  vision: ScanLine,
  page: LayoutTemplate,
  reports: ChartNoAxesColumnIncreasing,
  mail: Mail,
  users: UsersRound,
  settings: Settings,
};

export function WorkspaceShell({
  c,
  children,
}: {
  c: Workspace;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const lastFocused = useRef<string | null>(null);
  const tabs = tabsFor(c.session!.user.role);
  const navigationTabs = [
    ...tabs.filter(([id]) => id === 'page'),
    ...tabs.filter(([id]) => id !== 'page'),
  ];
  const publicOrigin =
    process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || 'http://127.0.0.1:5175';
  const selectedRows =
    c.tab === 'floor'
      ? c.data.tables
      : c.tab === 'orders'
        ? c.data.orders
        : c.tab === 'reservations'
          ? c.data.reservations
          : c.tab === 'alerts'
            ? c.data.events
            : undefined;
  const targetMissing =
    !!c.targetId &&
    !c.loading &&
    !!selectedRows &&
    !selectedRows.some((row) => row.id === c.targetId);

  useEffect(() => {
    if (!c.targetId || targetMissing) main.current?.focus();
  }, [c.tab, c.rid, c.targetId, targetMissing]);

  useEffect(() => {
    if (!c.targetId) {
      lastFocused.current = null;
      return;
    }
    const key = c.rid + '/' + c.tab + '/' + c.targetId;
    if (c.loading || key === lastFocused.current) return;
    const element = document.getElementById('entity-' + c.targetId);
    if (element) {
      element.focus();
      element.scrollIntoView({ block: 'center' });
      lastFocused.current = key;
    }
  }, [c.targetId, c.loading, c.data, c.rid, c.tab]);

  useEffect(() => {
    if (!menuOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [menuOpen]);

  const navigate = (tab: Tab) => {
    c.navigate(tab);
    setMenuOpen(false);
    main.current?.focus();
  };

  return (
    <>
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      <div
        className={
          'shell management-shell' +
          (c.tab === 'dashboard'
            ? ' dashboard-shell'
            : c.tab === 'floor'
              ? ' floor-shell'
              : '')
        }
      >
        <div className="mobile-bar">
          <strong>{c.restaurant!.name}</strong>
          <button
            className="secondary"
            ref={menuButton}
            aria-expanded={menuOpen}
            aria-controls="workspace-navigation"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}
            {menuOpen ? 'Cerrar menú' : 'Abrir menú'}
          </button>
        </div>
        <aside
          id="workspace-navigation"
          className={'workspace-nav' + (menuOpen ? ' is-open' : '')}
        >
          <div className="brand">
            <Image
              src="/zomak-white.svg"
              width={102}
              height={26}
              alt="Zomak"
              unoptimized
            />
          </div>
          <div className="workspace-identity">
            <Building2 aria-hidden />
            <div>
              <strong>{c.restaurant!.name}</strong>
              <small>{labels[c.session!.user.role]}</small>
            </div>
          </div>
          {c.restaurants.length > 1 && (
            <label className="tenant-label">
              Restaurante
              <select
                value={c.rid}
                onChange={(event) => {
                  c.selectRestaurant(event.target.value);
                  setMenuOpen(false);
                  main.current?.focus();
                }}
              >
                {c.restaurants.map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <nav aria-label="Secciones de Gestión">
            {navigationTabs.map(([id, label]) => {
              const Icon = sectionIcons[id];
              return (
                <button
                  className={
                    id === 'page'
                      ? 'digital-page-entry'
                      : c.tab === id
                        ? 'active'
                        : ''
                  }
                  aria-current={c.tab === id ? 'page' : undefined}
                  key={id}
                  onClick={() => navigate(id)}
                >
                  <Icon aria-hidden />
                  {label}
                  {id === 'page' && (
                    <ArrowUpRight className="nav-arrow" aria-hidden />
                  )}
                </button>
              );
            })}
          </nav>
          <div className="aside-foot">
            <p>{c.session!.user.name}</p>
            <button disabled={c.busy} onClick={() => void c.run(c.logout)}>
              <LogOut aria-hidden /> Cerrar sesión
            </button>
          </div>
        </aside>
        <main
          className="workspace"
          id="main-content"
          ref={main}
          tabIndex={-1}
          aria-labelledby="view-title"
        >
          <header>
            <div>
              <span className="eyebrow">{c.restaurant!.name}</span>
              <h1 id="view-title">{tabs.find(([id]) => id === c.tab)?.[1]}</h1>
            </div>
            <div className="header-tools">
              <span
                className="status"
                id="connection"
                role="status"
                data-live={c.connection === 'En vivo'}
              >
                <Radio aria-hidden />
                {c.connection}
              </span>
              <button
                className="secondary"
                onClick={() => void c.run(c.enableSound)}
              >
                <Volume2 aria-hidden /> Activar sonido
              </button>
              <a
                href={publicOrigin + '/' + c.restaurant!.slug}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink aria-hidden /> Página pública
                <span className="sr-only"> (abre otra pestaña)</span>
              </a>
            </div>
          </header>
          {c.error && (
            <p className="error" role="alert">
              {c.error}
            </p>
          )}
          {targetMissing && (
            <p className="note" role="status">
              El elemento seleccionado ya no está disponible en esta sección.
              Los datos pueden haber cambiado desde el Resumen.{' '}
              <button className="secondary" onClick={() => c.navigate(c.tab)}>
                Mostrar sección sin selección
              </button>
            </p>
          )}
          {children}
        </main>
      </div>
    </>
  );
}
