'use client';
import { useWorkspace } from '../hooks/use-workspace';
import { WorkspaceModal } from './WorkspaceModal';
import { Field } from '@/components/ui/Controls';
import { tabsFor, labels } from '@/config/navigation';
import { FloorScreen } from '@/features/floor/components/FloorScreen';
import { OrdersScreen } from '@/features/orders/components/OrdersScreen';
import { ReportsScreen } from '@/features/reports/components/ReportsScreen';
import { ProductsScreen } from '@/features/products/components/ProductsScreen';
import { ReservationsScreen } from '@/features/reservations/components/ReservationsScreen';
import { UsersScreen } from '@/features/users/components/UsersScreen';
import { AlertsScreen } from '@/features/alerts/components/AlertsScreen';
import { MailScreen } from '@/features/mail/components/MailScreen';
import { SettingsScreen } from '@/features/restaurants/components/SettingsScreen';
import { RestaurantsScreen } from '@/features/restaurants/components/RestaurantsScreen';
import { VisionScreen } from '@/features/vision/components/VisionScreen';
import { PageBuilder } from '@/features/page-builder/components/PageBuilder';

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
          <span className="eyebrow">RESTAURANT PLATFORM · BETA</span>
          <h1>Iniciar sesión</h1>
          <p>Prueba la operación completa de un restaurante.</p>
          {c.error && (
            <p className="error" role="alert">
              {c.error}
            </p>
          )}
          <Field
            label="Correo"
            name="email"
            type="email"
            defaultValue="admin@demo.local"
            required
          />
          <Field
            label="Contraseña"
            name="password"
            type="password"
            defaultValue="demo1234"
            required
          />
          <button disabled={c.busy}>Entrar</button>
          <details>
            <summary>Accesos de prueba</summary>
            <p>Contraseña para todos: demo1234</p>
            <p>
              Gerente: admin@demo.local
              <br />
              Mesero: mesero@demo.local
              <br />
              Cocina: cocina@demo.local
              <br />
              Plataforma: plataforma@demo.local
            </p>
          </details>
          <a href={publicOrigin} target="_blank" rel="noopener">
            Abrir directorio público
          </a>
        </form>
      </main>
    );
  const tabs = tabsFor(c.session.user.role);
  return (
    <>
      <div className="shell">
        <aside>
          <div className="brand">
            <span>RP</span>
            <div>
              <strong>{c.restaurant.name}</strong>
              <small>{labels[c.session.user.role]}</small>
            </div>
          </div>
          {c.restaurants.length > 1 && (
            <label className="tenant-label">
              Restaurante
              <select
                value={c.rid}
                onChange={(event) => c.selectRestaurant(event.target.value)}
              >
                {c.restaurants.map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <nav>
            {tabs.map(([id, label]) => (
              <button
                className={c.tab === id ? 'active' : ''}
                key={id}
                onClick={() => c.navigate(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="aside-foot">
            <button onClick={() => void c.run(c.logout)}>Cerrar sesión</button>
          </div>
        </aside>
        <section className="workspace">
          <header>
            <div>
              <span className="eyebrow">{c.restaurant.name}</span>
              <h1 id="view-title">{tabs.find(([id]) => id === c.tab)?.[1]}</h1>
            </div>
            <div className="header-tools">
              <span className="status" id="connection">
                {c.connection}
              </span>
              <button
                className="secondary"
                onClick={() => void c.run(c.enableSound)}
              >
                Activar sonido
              </button>
              <a
                href={publicOrigin + '/' + c.restaurant.slug}
                target="_blank"
                rel="noopener"
              >
                Página pública
              </a>
            </div>
          </header>
          {c.error && (
            <p className="error" role="alert">
              {c.error}
            </p>
          )}
          <div id="view">
            {c.loading && <p role="status">Actualizando…</p>}
            {(c.tab === 'dashboard' || c.tab === 'reports') && (
              <ReportsScreen c={c} />
            )}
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
            {c.tab === 'page' && <PageBuilder c={c} key={c.rid} />}
          </div>
        </section>
      </div>
      {c.modal && <WorkspaceModal key={c.modal.kind} c={c} />}
      {c.toast && (
        <div id="toast" className="toast" role="status">
          {c.toast}
        </div>
      )}
    </>
  );
}
