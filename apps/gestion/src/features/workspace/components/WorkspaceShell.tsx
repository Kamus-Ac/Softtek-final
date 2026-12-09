'use client';

import Image from 'next/image';
import {
  Armchair,
  BookOpen,
  Building2,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChefHat,
  ExternalLink,
  Gauge,
  Menu,
  PanelsTopLeft,
  Plus,
  RefreshCw,
  ReceiptText,
  ScanLine,
  Volume2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { service, tabsFor } from '@/config/navigation';
import { NotificationMenu } from '@/features/alerts/components/NotificationMenu';
import { Notice } from '@/components/ui/Feedback';
import { workspaceQuery } from '../workspace-feedback';
import type { Tab } from '@/types/domain';
import type { Workspace } from '../hooks/use-workspace';
import { isAccountTab, WorkspaceAccountMenu } from './WorkspaceAccountMenu';

const sectionIcons: Record<
  Exclude<Tab, 'settings' | 'restaurants' | 'users' | 'mail' | 'alerts'>,
  LucideIcon
> = {
  dashboard: Gauge,
  floor: Armchair,
  orders: ReceiptText,
  kitchen: ChefHat,
  reservations: CalendarDays,
  products: BookOpen,
  vision: ScanLine,
  page: PanelsTopLeft,
  reports: ChartNoAxesColumnIncreasing,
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
  const user = c.session!.user;
  const restaurant = c.restaurant!;
  const tabs = tabsFor(user.role);
  const sectionName = tabs.find(([id]) => id === c.tab)?.[1];
  const query = workspaceQuery(c);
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
            ? c.alerts?.events
            : undefined;
  const targetMissing =
    !!c.targetId &&
    !c.loading &&
    !!selectedRows &&
    !selectedRows.some((row) => row.id === c.targetId);

  useEffect(() => {
    if (!c.targetId || targetMissing) {
      main.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    }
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
      element.focus({ preventScroll: true });
      if (c.tab === 'settings') window.scrollTo({ top: 0 });
      else element.scrollIntoView({ block: 'center' });
      lastFocused.current = key;
    }
  }, [c.targetId, c.loading, c.data, c.alerts?.events, c.rid, c.tab]);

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

  const navigate = (tab: Tab, entityId?: string) => {
    c.navigate(tab, entityId);
    setMenuOpen(false);
    main.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      <div
        className={
          'management-shell min-h-dvh bg-canvas text-ink' +
          (c.tab === 'dashboard' ? ' dashboard-shell' : '') +
          (c.tab === 'floor' ? ' floor-shell' : '')
        }
      >
        <header className="sticky top-0 z-20 bg-panel">
          <div className="mx-auto grid min-h-16 max-w-[100rem] grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 px-3 sm:px-6 desktop:grid-cols-[12rem_minmax(0,1fr)_auto] desktop:gap-x-6">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                className="header-control size-10 px-0! desktop:hidden"
                ref={menuButton}
                aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
                aria-expanded={menuOpen}
                aria-controls="workspace-navigation"
                onClick={() => setMenuOpen(!menuOpen)}
              >
                {menuOpen ? (
                  <X className="size-5" aria-hidden />
                ) : (
                  <Menu className="size-5" aria-hidden />
                )}
              </button>
              <Image
                src="/zomak-wordmark.svg"
                width={97}
                height={35}
                alt="Zomak"
                className="zomak-wordmark block h-auto w-[4.5rem] sm:w-[5.5rem]"
                unoptimized
                priority
              />
            </div>

            <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 py-2.5 desktop:col-span-1 desktop:row-start-auto desktop:py-0">
              <h1
                id="view-title"
                className="m-0 text-base font-semibold tracking-tight sm:text-lg"
              >
                {sectionName}
              </h1>
              {c.tab === 'orders' && (
                <div
                  role="group"
                  aria-label="Opciones de Pedidos"
                  className="flex flex-wrap gap-2"
                >
                  {service(user.role) && (
                    <button
                      type="button"
                      className="header-control header-primary"
                      aria-label="+ Pedido"
                      onClick={() => void c.run(() => c.newOrder())}
                    >
                      <Plus aria-hidden className="size-4" /> Pedido
                    </button>
                  )}
                  <button
                    type="button"
                    className="header-control"
                    onClick={c.refresh}
                  >
                    <RefreshCw aria-hidden className="size-4" /> Actualizar
                  </button>
                </div>
              )}
            </div>

            <div className="col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-1.5 sm:gap-2 desktop:col-start-3">
              <span
                id="connection"
                role="status"
                className={
                  'shrink-0 items-center gap-2 rounded-md text-xs font-medium text-white max-lg:sr-only lg:inline-flex lg:px-2.5 lg:py-1 ' +
                  (c.connection === 'En vivo'
                    ? 'bg-success-fill'
                    : c.connection === 'Conectando…'
                      ? 'bg-primary-fill'
                      : 'bg-warning-fill')
                }
              >
                <span
                  className="size-1.5 rounded-full bg-current"
                  aria-hidden
                />
                {c.connection}
              </span>
              <button
                type="button"
                className="header-control size-10 px-0!"
                onClick={() => void c.run(c.enableSound)}
                aria-label="Activar sonido"
                title="Activar sonido"
              >
                <Volume2 className="size-4" aria-hidden />
              </button>
              {service(user.role) && (
                <NotificationMenu
                  key={c.rid}
                  c={c}
                  onToggle={() => setMenuOpen(false)}
                  openAlerts={(entityId) => navigate('alerts', entityId)}
                />
              )}
              <WorkspaceAccountMenu
                c={c}
                tabs={tabs}
                navigate={navigate}
                onToggle={() => setMenuOpen(false)}
              />
            </div>
          </div>
        </header>
        <div className="mx-auto grid max-w-[100rem] items-start gap-4 px-3 py-4 sm:px-6 sm:py-6 desktop:grid-cols-[12rem_minmax(0,1fr)] desktop:gap-6">
          <aside
            id="workspace-navigation"
            className={
              'workspace-nav min-w-0 flex-col gap-3 desktop:sticky desktop:top-[5.5rem] desktop:flex desktop:h-[calc(100dvh-7rem)]' +
              (menuOpen ? ' flex' : ' hidden')
            }
          >
            <div className="min-h-0 rounded-xl bg-panel p-2 desktop:overflow-y-auto desktop:[scrollbar-width:thin]">
              <div className="mb-2 min-w-0 rounded-lg bg-subtle px-2 py-2.5">
                {c.restaurants.length > 1 ? (
                  <label className="min-w-0 gap-1 text-xs font-medium text-muted">
                    Restaurante
                    <select
                      className="w-full min-w-0 truncate text-xs"
                      value={c.rid}
                      onChange={(event) => {
                        c.selectRestaurant(event.target.value);
                        setMenuOpen(false);
                        main.current?.focus({ preventScroll: true });
                      }}
                    >
                      {c.restaurants.map((r) => (
                        <option value={r.id} key={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="flex items-center gap-2">
                    <Building2
                      className="size-4 shrink-0 text-muted"
                      aria-hidden
                    />
                    <strong className="min-w-0 text-sm font-semibold wrap-break-word">
                      {restaurant.name}
                    </strong>
                  </div>
                )}
              </div>
              <nav
                aria-label="Secciones de Gestión"
                className="grid gap-0.5 max-desktop:grid-cols-2"
              >
                {tabs.map(([id, label]) => {
                  if (id === 'alerts' || isAccountTab(id)) return null;
                  const Icon = sectionIcons[id];
                  return (
                    <button
                      type="button"
                      className="flex min-h-9 min-w-0 items-center gap-2.5 rounded-md bg-transparent px-2.5 py-1.5 text-left text-[0.8125rem] text-muted hover:bg-subtle hover:text-ink aria-[current=page]:bg-primary-fill aria-[current=page]:font-semibold aria-[current=page]:text-white max-desktop:min-h-11"
                      aria-current={c.tab === id ? 'page' : undefined}
                      key={id}
                      onClick={() => navigate(id)}
                    >
                      <Icon
                        className="size-4 shrink-0"
                        strokeWidth={1.7}
                        aria-hidden
                      />
                      <span className="min-w-0 wrap-break-word">{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <a
              className="header-control justify-between bg-white px-3 text-neutral-800 hover:bg-neutral-100 desktop:mt-auto"
              href={publicOrigin + '/' + restaurant.slug}
              target="_blank"
              rel="noopener noreferrer"
            >
              Página pública{' '}
              <ExternalLink
                className="size-4 shrink-0 text-neutral-600"
                aria-hidden
              />
              <span className="sr-only"> (abre otra pestaña)</span>
            </a>
          </aside>
          <main
            className="workspace min-w-0 pb-6 outline-none"
            id="main-content"
            ref={main}
            tabIndex={-1}
            aria-labelledby="view-title"
          >
            {c.operationError && (
              <Notice
                title={'No se completó la acción en ' + sectionName}
                tone="error"
              >
                {c.operationError}
              </Notice>
            )}
            {c.loadError && !c.offline && (
              <Notice
                title={
                  c.tab === 'reservations'
                    ? 'No se pudo actualizar la agenda.'
                    : 'No fue posible consultar ' + (query?.name ?? sectionName)
                }
                tone="error"
                action={
                  c.loading
                    ? undefined
                    : { label: 'Reintentar consulta', onClick: c.refresh }
                }
              >
                {c.loadError}
                {query?.hasData &&
                  ' Se conserva la última consulta disponible.'}
              </Notice>
            )}
            {c.offline &&
              c.tab !== 'dashboard' &&
              c.tab !== 'floor' &&
              c.tab !== 'alerts' && (
                <Notice title={'Sin conexión en ' + sectionName} tone="warning">
                  {query?.hasData
                    ? 'Puedes consultar los últimos datos disponibles. Las acciones requieren conexión.'
                    : 'Conéctate a internet para recuperar los datos y continuar.'}
                </Notice>
              )}
            {targetMissing && (
              <Notice
                tone="warning"
                title="El elemento seleccionado ya no está disponible"
                action={{
                  label: 'Mostrar sección sin selección',
                  onClick: () => c.navigate(c.tab),
                }}
              >
                Los datos pueden haber cambiado desde el Resumen.
              </Notice>
            )}
            {children}
          </main>
        </div>
      </div>
    </>
  );
}
