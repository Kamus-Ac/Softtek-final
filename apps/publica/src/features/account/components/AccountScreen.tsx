'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AuthForm, type AuthMode } from '@/features/auth/components/AuthForm';
import {
  useCustomer,
  useCustomerApi,
} from '@/features/auth/components/CustomerSession';
import type { Reservation } from '@/types/domain';
import { errorMessage, privateReservationPath, when } from '@/lib/format';

const simulation = process.env.ZOMAK_FIXTURE_PROFILE === 'simulation';
const fixtureLogins = Boolean(process.env.ZOMAK_FIXTURE_PROFILE);
const fixturePassword = process.env.ZOMAK_FIXTURE_LOGIN_HINT || '';

export function AccountScreen() {
  const { session, ready, save } = useCustomer();
  const api = useCustomerApi();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('login');
  const [next, setNext] = useState('');
  useEffect(() => {
    // ?modo=registro abre la pestaña de registro; ?volver=/ruta regresa ahí
    // después de entrar (solo rutas internas).
    const params = new URLSearchParams(window.location.search);
    const back = params.get('volver') || '';
    queueMicrotask(() => {
      if (params.get('modo') === 'registro') setMode('register');
      if (back.startsWith('/') && !back.startsWith('//')) setNext(back);
    });
  }, []);
  useEffect(() => {
    if (!session) return;
    let active = true;
    api
      .request<Reservation[]>('/api/customer/reservations')
      .then((result) => {
        if (active) setReservations(result);
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [api, session, revision]);
  async function logout() {
    try {
      await api.post('/api/auth/logout');
    } finally {
      save(null);
      setReservations([]);
    }
  }
  async function cancel(id: string) {
    setBusy(true);
    setError('');
    try {
      await api.post(
        '/api/customer/reservations/' + encodeURIComponent(id) + '/cancel',
      );
      setRevision((value) => value + 1);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  if (!ready) return <p role="status">Cargando tu cuenta…</p>;
  if (!session)
    return (
      <section className="go-auth-page">
        <h1>
          {mode === 'register' ? 'Crea tu cuenta' : 'Bienvenido de nuevo'}
        </h1>
        <p className="go-auth-lead">
          Con tu cuenta de Zomak GO tus datos se rellenan solos al reservar y
          ves todas tus reservas en un lugar.
        </p>
        {simulation && (
          <p className="notice">
            SIMULACIÓN · Datos ficticios. Contraseña de prueba:{' '}
            {fixturePassword}.
          </p>
        )}
        <AuthForm
          key={mode}
          initialMode={mode}
          onModeChange={setMode}
          defaults={
            fixtureLogins
              ? {
                  email: simulation
                    ? 'cliente@simulation.test'
                    : 'cliente@demo.local',
                  password: fixturePassword,
                }
              : undefined
          }
          onDone={() => {
            if (next) router.push(next);
          }}
        />
      </section>
    );
  return (
    <>
      <section className="row">
        <div>
          <h1>Mis reservas</h1>
          <p>
            {session.user.name} · {session.user.email}
          </p>
        </div>
        <button
          onClick={() =>
            void logout().catch((error) => setError(errorMessage(error)))
          }
        >
          Cerrar sesión
        </button>
      </section>
      <p role="alert">{error}</p>
      <section className="card">
        {reservations.length ? (
          reservations.map((r) => (
            <article className="reservation-row" key={r.id}>
              <div>
                <h2>{r.restaurant.name}</h2>
                <p>
                  {when(r.startsAt)} · {r.guests} personas · {r.status}
                </p>
              </div>
              <Link
                href={privateReservationPath(r.confirmationUrl!)}
                prefetch={false}
              >
                Consultar reserva
              </Link>
              {r.status === 'confirmed' && (
                <button disabled={busy} onClick={() => void cancel(r.id)}>
                  Cancelar reserva
                </button>
              )}
            </article>
          ))
        ) : (
          <p>
            Tu próxima reserva aparecerá aquí. Las reservas hechas como invitado
            se consultan mediante el enlace de confirmación.
          </p>
        )}
      </section>
    </>
  );
}
