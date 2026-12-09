'use client';
import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useWorkspace } from '../hooks/use-workspace';
import { WorkspaceModal } from './WorkspaceModal';
import { Field } from '@/components/ui/Controls';
import {
  ConfirmationToast,
  LoadingState,
  Notice,
} from '@/components/ui/Feedback';
import { WorkspaceShell } from './WorkspaceShell';
import { workspaceQuery } from '../workspace-feedback';
import { FloorScreen } from '@/features/floor/components/FloorScreen';
import { OrdersScreen } from '@/features/orders/components/OrdersScreen';
import { ReportsScreen } from '@/features/reports/components/ReportsScreen';
import { DashboardScreen } from '@/features/dashboard/components/DashboardScreen';
import { ProductsScreen } from '@/features/products/components/ProductsScreen';
import { ReservationsScreen } from '@/features/reservations/components/ReservationsScreen';
import { UsersScreen } from '@/features/users/components/UsersScreen';
import { AlertsScreen } from '@/features/alerts/components/AlertsScreen';
import { MailScreen } from '@/features/mail/components/MailScreen';
import { SettingsScreen } from '@/features/restaurants/components/SettingsScreen';
import { RestaurantsScreen } from '@/features/restaurants/components/RestaurantsScreen';
import { VisionScreen } from '@/features/vision/components/VisionScreen';
import { PageBuilder } from '@/features/page-builder/components/PageBuilder';
import {
  SimulationGuide,
  simulationEnabled,
} from '@/features/simulation/components/SimulationGuide';
import { LandingPage } from '@/features/landing/components/LandingPage';

const fixtureLogins = Boolean(process.env.ZOMAK_FIXTURE_PROFILE);
const fixturePassword = process.env.ZOMAK_FIXTURE_LOGIN_HINT || '';

export type ManagementEntry = 'landing' | 'login';

export function ManagementApp({
  entry = 'landing',
}: {
  entry?: ManagementEntry;
}) {
  const c = useWorkspace();
  // La landing solo se muestra a quien aún no inició sesión en esta visita;
  // al cerrar sesión se vuelve directo al formulario de acceso.
  const [view, setView] = useState<ManagementEntry>(entry);
  if (c.session && view === 'landing') setView('login');
  const publicOrigin =
    process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || 'http://127.0.0.1:5175';
  if (!c.ready)
    return (
      <main className="login-shell">
        <LoadingState
          title="Preparando Gestión"
          description="Estamos comprobando tu sesión y el restaurante activo."
          shape="workspace"
        />
      </main>
    );
  if ((!c.session || !c.restaurant) && view === 'landing')
    return <LandingPage loginHref="/acceso" publicOrigin={publicOrigin} />;
  if (!c.session || !c.restaurant)
    return (
      <main className="login-shell">
        <form
          className="login-card"
          onSubmit={(event) => {
            event.preventDefault();
            void c.login(Object.fromEntries(new FormData(event.currentTarget)));
          }}
        >
          {entry === 'landing' ? (
            <button
              type="button"
              className="login-back"
              onClick={() => setView('landing')}
            >
              ← Volver al inicio
            </button>
          ) : (
            <Link className="login-back" href="/">
              ← Volver al inicio
            </Link>
          )}
          <SimulationGuide />
          <Image
            src="/zomak-wordmark.svg"
            alt="Zomak"
            width={97}
            height={35}
            className="zomak-wordmark mb-3 block h-auto"
            unoptimized
            priority
          />
          <h1>Iniciar sesión</h1>
          {c.error && (
            <Notice tone="error" title="Revisa tu acceso a Gestión">
              {c.error}
            </Notice>
          )}
          <Field
            label="Correo"
            name="email"
            type="email"
            defaultValue={
              fixtureLogins
                ? simulationEnabled
                  ? 'admin@simulation.test'
                  : 'admin@demo.local'
                : ''
            }
            required
          />
          <Field
            label="Contraseña"
            name="password"
            type="password"
            defaultValue={fixturePassword}
            required
          />
          <button disabled={c.busy}>
            {c.busy ? 'Verificando acceso…' : 'Entrar'}
          </button>
          {c.busy && (
            <p role="status" className="mt-0 text-sm text-muted">
              Estamos validando tus datos de acceso y recuperando los
              restaurantes disponibles.
            </p>
          )}
          {fixtureLogins && !simulationEnabled && (
            <details>
              <summary>Accesos de prueba</summary>
              <p>Contraseña de prueba: {fixturePassword}</p>
              <p>
                Gerente: admin@demo.local
                <br />
                Mesero: mesero@demo.local
                <br />
                Cocina: cocina@demo.local
              </p>
            </details>
          )}
          <a href={publicOrigin} target="_blank" rel="noopener">
            Abrir directorio público
          </a>
        </form>
      </main>
    );
  if (c.tab === 'page') return <PageBuilder c={c} key={c.rid} />;
  const query = workspaceQuery(c);
  const waitingForData = query && !query.hasData;
  return (
    <>
      <WorkspaceShell c={c}>
        <SimulationGuide c={c} />
        <div id="view">
          {waitingForData && !c.offline && !c.loadError && (
            <LoadingState
              title={query.title}
              description={query.description}
              shape={query.shape}
            />
          )}
          {query?.hasData && c.loading && (
            <LoadingState
              title={'Actualizando ' + query.name}
              description="Puedes seguir consultando la última información recibida."
            />
          )}
          {!waitingForData && (
            <>
              {c.tab === 'dashboard' && <DashboardScreen c={c} key={c.rid} />}
              {c.tab === 'reports' && <ReportsScreen c={c} />}
              {c.tab === 'floor' && <FloorScreen c={c} />}
              {(c.tab === 'orders' || c.tab === 'kitchen') && (
                <OrdersScreen c={c} />
              )}
              {c.tab === 'products' && <ProductsScreen c={c} />}
              {c.tab === 'reservations' && <ReservationsScreen c={c} />}
              {c.tab === 'users' && <UsersScreen c={c} />}
              {c.tab === 'settings' && <SettingsScreen c={c} />}
              {c.tab === 'restaurants' && <RestaurantsScreen c={c} />}
              {c.tab === 'alerts' && <AlertsScreen c={c} />}
              {c.tab === 'mail' && <MailScreen c={c} />}
              {c.tab === 'vision' && <VisionScreen c={c} key={c.rid} />}
            </>
          )}
        </div>
      </WorkspaceShell>
      {c.modal && <WorkspaceModal key={c.modal.kind} c={c} />}
      {c.toast && (
        <ConfirmationToast message={c.toast.message} tone={c.toast.tone} />
      )}
    </>
  );
}
