'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Field } from '@/components/ui/Field';
import {
  useCustomer,
  useCustomerApi,
} from '@/features/auth/components/CustomerSession';
import type { Session, Reservation } from '@/types/domain';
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
  async function authenticate(
    event: FormEvent<HTMLFormElement>,
    register: boolean,
  ) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const next = await api.post<Session>(
        register ? '/api/auth/register' : '/api/auth/login',
        input,
      );
      if (next.user.role !== 'customer')
        throw new Error(
          'Esta sección es para clientes. El equipo entra en Gestión.',
        );
      save(next);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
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
      <>
        <h1>Tu cuenta de cliente</h1>
        {simulation && (
          <p className="notice">
            SIMULACIÓN · Datos ficticios. Contraseña de prueba:{' '}
            {fixturePassword}.
          </p>
        )}
        <p className="form-error" role="alert">
          {error}
        </p>
        <div className="public-split">
          <section className="card">
            <h2>Iniciar sesión</h2>
            <form onSubmit={(event) => void authenticate(event, false)}>
              <Field
                label="Correo"
                name="email"
                type="email"
                defaultValue={
                  fixtureLogins
                    ? simulation
                      ? 'cliente@simulation.test'
                      : 'cliente@demo.local'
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
              <button disabled={busy}>Entrar</button>
            </form>
          </section>
          <section className="card">
            <h2>Crear cuenta</h2>
            <form onSubmit={(event) => void authenticate(event, true)}>
              <Field label="Nombre" name="name" required />
              <Field label="Correo" name="email" type="email" required />
              <Field
                label="Contraseña"
                name="password"
                type="password"
                minLength={8}
                required
              />
              <button disabled={busy}>Registrarme</button>
            </form>
          </section>
        </div>
      </>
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
