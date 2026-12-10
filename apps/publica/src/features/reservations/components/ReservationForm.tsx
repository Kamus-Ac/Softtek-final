'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { CalendarRange, Clock, Users } from 'lucide-react';
import { Field } from '@/components/ui/Field';
import { AuthForm } from '@/features/auth/components/AuthForm';
import {
  useCustomer,
  useCustomerApi,
} from '@/features/auth/components/CustomerSession';
import {
  FloorMap,
  type MapTableState,
} from '@/features/restaurants/components/FloorMap';
import { today, errorMessage, privateReservationPath } from '@/lib/format';
import type {
  AvailableTable,
  LiveFloor,
  LiveTable,
  ReservationCreated,
} from '@/types/domain';

/** Cada cuánto se refresca el aforo en vivo (la visión actualiza las mesas). */
const LIVE_REFRESH_MS = 10_000;

function initial(name: string) {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function occupancyTone(percent: number | null) {
  if (percent === null) return 'is-unknown';
  if (percent >= 100) return 'is-full';
  if (percent >= 70) return 'is-busy';
  return 'is-calm';
}

/**
 * Reserva del perfil público (Figma «Regiomontacos - Landing»): aforo en vivo,
 * mapa 2D/3D de mesas y formulario. La disponibilidad la decide la API
 * (`/availability`): para la próxima hora y media solo ofrece mesas libres
 * según el aforo en vivo, y para más tarde descarta las ya reservadas.
 */
export function ReservationForm({
  slug,
  initialFloor,
}: {
  slug: string;
  initialFloor: LiveFloor | null;
}) {
  const { session, save } = useCustomer();
  const [authOpen, setAuthOpen] = useState(false);
  const api = useCustomerApi();
  const router = useRouter();
  const [floor, setFloor] = useState(initialFloor);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('14:00');
  const [guests, setGuests] = useState('2');
  const [tables, setTables] = useState<AvailableTable[]>([]);
  const [checkedQuery, setCheckedQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const query = new URLSearchParams({ date, time, guests }).toString();
  const checked = checkedQuery !== '' && checkedQuery === query;
  // La consulta más reciente gana: evita que una respuesta lenta pise a otra.
  const latest = useRef('');

  const availability = useCallback(
    async (criteria: string, prefer = '', quiet = false) => {
      latest.current = criteria;
      if (!quiet) {
        setBusy(true);
        setError('');
      }
      try {
        const result = await api.request<AvailableTable[]>(
          '/public/restaurants/' +
            encodeURIComponent(slug) +
            '/availability?' +
            criteria,
        );
        if (latest.current !== criteria) return;
        setTables(result);
        setCheckedQuery(criteria);
        setSelected((current) => {
          const wanted = prefer || current;
          return result.some((t) => t.id === wanted)
            ? wanted
            : (result[0]?.id ?? '');
        });
        if (prefer && !result.some((t) => t.id === prefer))
          setMessage(
            'Esa mesa no está disponible en ese horario; te sugerimos otra.',
          );
        else
          setMessage(
            result.length
              ? 'Mesa lista. Confirma tus datos para reservar.'
              : 'No hay mesas para ese horario y grupo. Prueba otra hora, fecha o cantidad de personas.',
          );
      } catch (error) {
        if (!quiet) setError(errorMessage(error));
      } finally {
        if (!quiet) setBusy(false);
      }
    },
    [api, slug],
  );

  // Aforo en vivo: refresca el plano y, si ya se consultó un horario, también
  // su disponibilidad (una mesa puede ocuparse mientras el cliente decide).
  const liveQuery = useRef('');
  useEffect(() => {
    liveQuery.current = checked ? checkedQuery : '';
  }, [checked, checkedQuery]);
  useEffect(() => {
    let stopped = false;
    async function tick() {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await api.request<LiveFloor>(
          '/public/restaurants/' + encodeURIComponent(slug) + '/floor',
        );
        if (!stopped) {
          setFloor(next);
          if (liveQuery.current) void availability(liveQuery.current, '', true);
        }
      } catch {
        // Se conserva el último aforo conocido; el sello de hora lo delata.
      }
    }
    const timer = setInterval(tick, LIVE_REFRESH_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [api, slug, availability]);

  const available = new Set(checked ? tables.map((t) => t.id) : []);
  const stateOf = (table: LiveTable): MapTableState => {
    if (checked) {
      if (table.id === selected) return 'selected';
      if (available.has(table.id)) return 'available';
      return table.status === 'occupied' ? 'occupied' : 'taken';
    }
    if (table.status === 'free') return 'free';
    return table.status === 'occupied' ? 'occupied' : 'taken';
  };
  const pick = (id: string) => {
    if (checked && available.has(id)) {
      setSelected(id);
      setMessage('Mesa lista. Confirma tus datos para reservar.');
    } else void availability(query, id);
  };

  async function signOut() {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Aunque la API no responda, la sesión local se cierra.
    } finally {
      save(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      if (!checked || !selected)
        throw new Error('Consulta disponibilidad para ese horario.');
      const result = await api.post<ReservationCreated>(
        '/public/restaurants/' + encodeURIComponent(slug) + '/reservations',
        {
          ...input,
          date,
          time,
          guests: Number(guests),
          tableId: selected,
          consent: input.consent === 'on',
        },
      );
      router.push(privateReservationPath(result.confirmationUrl));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const percent = floor?.occupancy ?? null;
  const selectedTable = tables.find((t) => t.id === selected);
  return (
    <section className="go-profile-section" id="reservar">
      <h2>Reserva tu mesa</h2>
      <div
        className={'go-occupancy ' + occupancyTone(percent)}
        role="status"
        aria-live="polite"
      >
        <span className="go-live-dot" aria-hidden />
        <div>
          <strong>
            Aforo en vivo:{' '}
            {percent === null ? 'sin datos' : percent + '% ocupado'}
          </strong>
          <small>
            {floor
              ? floor.freeTables +
                ' de ' +
                floor.totalTables +
                ' mesas libres ahora · actualizado ' +
                new Date(floor.updatedAt).toLocaleTimeString('es-MX', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  timeZone: 'America/Mexico_City',
                })
              : 'El restaurante aún no comparte su aforo.'}
          </small>
        </div>
        {percent !== null ? (
          <span className="go-occupancy-bar" aria-hidden>
            <span style={{ width: Math.min(percent, 100) + '%' }} />
          </span>
        ) : null}
      </div>
      {floor && floor.tables.length ? (
        <>
          <div className="go-toggle" role="group" aria-label="Vista del mapa">
            {(['2d', '3d'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={view === mode}
                onClick={() => setView(mode)}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
          <FloorMap
            tables={floor.tables}
            areas={floor.areas}
            stateOf={stateOf}
            view={view}
            onPick={pick}
          />
          <ul className="go-legend" aria-label="Simbología">
            <li className="is-free">Libre</li>
            <li className="is-selected">Tu mesa</li>
            <li className="is-occupied">Ocupada ahora</li>
            <li className="is-taken">No disponible</li>
          </ul>
        </>
      ) : null}
      <div className="go-reserve">
        <div className="go-reserve-row">
          <label>
            Fecha
            <span className="go-input">
              <CalendarRange size={17} aria-hidden />
              <input
                name="date"
                type="date"
                value={date}
                min={today()}
                required
                onChange={(e) => setDate(e.target.value)}
              />
            </span>
          </label>
          <label>
            Hora
            <span className="go-input">
              <Clock size={17} aria-hidden />
              <input
                name="time"
                type="time"
                value={time}
                step="1800"
                required
                onChange={(e) => setTime(e.target.value)}
              />
            </span>
          </label>
          <label>
            Personas
            <span className="go-input">
              <Users size={17} aria-hidden />
              <select
                name="guests"
                value={guests}
                required
                onChange={(e) => setGuests(e.target.value)}
              >
                {Array.from({ length: 30 }, (_, i) => String(i + 1)).map(
                  (n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ),
                )}
              </select>
            </span>
          </label>
        </div>
        <small className="go-hint">
          Para la próxima hora y media solo se ofrecen mesas libres según el
          aforo en vivo. Duración estimada: 90 minutos.
        </small>
        <button
          type="button"
          className="go-primary"
          disabled={busy}
          onClick={() => void availability(query)}
        >
          Consultar disponibilidad
        </button>
        <p className="message" role="status">
          {message}
        </p>
        {checked && selectedTable ? (
          session ? (
            <div className="go-signed-in" role="status">
              <span className="go-avatar" aria-hidden>
                {initial(session.user.name)}
              </span>
              <p>
                Reservas como <strong>{session.user.name}</strong>
                <small>{session.user.email}</small>
              </p>
              <button
                type="button"
                className="go-link-button"
                onClick={() => void signOut()}
              >
                No soy yo
              </button>
            </div>
          ) : (
            <div className="go-account-prompt">
              <p>
                <strong>¿Tienes cuenta en Zomak GO?</strong> Entra o regístrate
                y rellenamos tu nombre y correo por ti.
              </p>
              {authOpen ? (
                <AuthForm compact onDone={() => setAuthOpen(false)} />
              ) : (
                <button
                  type="button"
                  className="go-secondary"
                  onClick={() => setAuthOpen(true)}
                >
                  Iniciar sesión o crear cuenta
                </button>
              )}
            </div>
          )
        ) : null}
        {checked && selectedTable ? (
          <form data-form="reserve" className="go-contact" onSubmit={submit}>
            {/* Alternativa al mapa con teclado o lector de pantalla. */}
            <label>
              Mesa disponible
              <select
                name="tableId"
                value={selected}
                required
                onChange={(e) => setSelected(e.target.value)}
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} · {t.seats} personas
                  </option>
                ))}
              </select>
            </label>
            <Field
              label="Tu nombre"
              name="name"
              key={'name-' + session?.user.id}
              defaultValue={session?.user.name || ''}
              required
            />
            <Field
              label="Correo de confirmación"
              name="email"
              key={'email-' + session?.user.id}
              type="email"
              defaultValue={session?.user.email || ''}
              readOnly={Boolean(session)}
              title={
                session
                  ? 'Las reservas con cuenta usan el correo de tu cuenta.'
                  : undefined
              }
              required
            />
            <label className="consent">
              <input name="consent" type="checkbox" required /> Acepto que se
              use mi nombre y correo para gestionar esta reserva.
            </label>
            <small>
              En esta beta el correo se guarda en una bandeja demo; la
              confirmación y cancelación funcionan aquí.
            </small>
            <button
              id="confirm-reservation"
              className="go-primary"
              disabled={busy}
            >
              Confirmar reserva
            </button>
          </form>
        ) : null}
        <p className="form-error" role="alert">
          {error}
        </p>
      </div>
    </section>
  );
}
