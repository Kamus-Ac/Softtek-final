'use client';
import Image from 'next/image';
import { useWorkspace } from '../hooks/use-workspace';
import { WorkspaceModal } from './WorkspaceModal';
import { Field } from '@/components/ui/Controls';
import { WorkspaceShell } from './WorkspaceShell';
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

const fixtureLogins = Boolean(process.env.ZOMAK_FIXTURE_PROFILE);
const fixturePassword = process.env.ZOMAK_FIXTURE_LOGIN_HINT || '';

export function ManagementApp() {
  const c = useWorkspace();
  const publicOrigin =
    process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || 'http://127.0.0.1:5175';
  if (!c.ready)
    return (
      <main className="login-shell">
        <p role="status">Cargando gestión…</p>
      </main>
    );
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
            <p className="error" role="alert">
              {c.error}
            </p>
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
          <button disabled={c.busy}>Entrar</button>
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
  return (
    <>
      <WorkspaceShell c={c}>
        <SimulationGuide c={c} />
        <div id="view">
          {c.loading && <p role="status">Actualizando…</p>}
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
        </div>
      </WorkspaceShell>
      {c.modal && <WorkspaceModal key={c.modal.kind} c={c} />}
      {c.toast && (
        <div id="toast" className="toast" role="status">
          {c.toast}
        </div>
      )}
    </>
  );
}
