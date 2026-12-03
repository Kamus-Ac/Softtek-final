'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { labels, tabsFor } from '@/config/navigation';
import type { Tab } from '@/types/domain';
import type { Workspace } from '../hooks/use-workspace';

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
            {menuOpen ? 'Cerrar menú' : 'Abrir menú'}
          </button>
        </div>
        <aside
          id="workspace-navigation"
          className={'workspace-nav' + (menuOpen ? ' is-open' : '')}
        >
          <div className="brand">
            <span aria-hidden="true">RP</span>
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
            {tabs.map(([id, label]) => (
              <button
                className={c.tab === id ? 'active' : ''}
                aria-current={c.tab === id ? 'page' : undefined}
                key={id}
                onClick={() => navigate(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="aside-foot">
            <p>{c.session!.user.name}</p>
            <button disabled={c.busy} onClick={() => void c.run(c.logout)}>
              Cerrar sesión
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
              <span className="status" id="connection" role="status">
                {c.connection}
              </span>
              <button
                className="secondary"
                onClick={() => void c.run(c.enableSound)}
              >
                Activar sonido
              </button>
              <a
                href={publicOrigin + '/' + c.restaurant!.slug}
                target="_blank"
                rel="noopener noreferrer"
              >
                Página pública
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
