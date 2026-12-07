import { useId, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel, Field } from '@/components/ui/Controls';
import { dateTime, localDate } from '@/lib/format';
import { agenda, dayLabel, reservationTime, shifts } from '../agenda';

export function ReservationsScreen({ c }: { c: Workspace }) {
  return (
    <ReservationsAgenda
      key={c.base + '/' + c.session!.user.id + '/' + (c.targetId || '')}
      c={c}
    />
  );
}
function ReservationsAgenda({ c }: { c: Workspace }) {
  const [date, setDate] = useState(''),
    [shift, setShift] = useState(''),
    [status, setStatus] = useState(''),
    [query, setQuery] = useState('');
  const id = useId();
  const rows = c.data.reservations;
  const groups = agenda(rows || [], { date, shift, status, query });
  const selected = groups.flatMap((group) => group.reservations);
  const confirmed = selected.filter((row) => row.status === 'confirmed');
  const paused = c.busy || c.loading || c.offline || !!c.error || !rows;
  return (
    <div className="reservations-screen">
      <Panel
        title="Agenda de reservas"
        actions={
          <>
            <button
              disabled={paused}
              onClick={() => c.setModal({ kind: 'reservation' })}
            >
              + Reserva
            </button>
            <button disabled={c.loading || c.offline} onClick={c.refresh}>
              Actualizar reservas
            </button>
          </>
        }
      >
        <p>
          Fechas y horas de Ciudad de México. Las franjas sirven para filtrar la
          agenda; no representan turnos de personal.
        </p>
        <div className="reservation-filters">
          <Field
            label="Filtrar por fecha"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <div className="reservation-filter">
            <label htmlFor={id + '-shift'}>Turno (franja horaria)</label>
            <select
              id={id + '-shift'}
              value={shift}
              onChange={(event) => setShift(event.target.value)}
            >
              {shifts.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="reservation-filter">
            <label htmlFor={id + '-status'}>Estado de reserva</label>
            <select
              id={id + '-status'}
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Todos los estados</option>
              <option value="confirmed">Confirmada</option>
              <option value="arrived">Llegó</option>
              <option value="completed">Completada</option>
              <option value="cancelled">Cancelada</option>
            </select>
          </div>
          <Field
            label="Buscar cliente, correo, mesa o referencia"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="actions reservation-shortcuts">
          <button className="secondary" onClick={() => setDate(localDate())}>
            Hoy (CDMX)
          </button>
          {(date || shift || status || query) && (
            <button
              className="secondary"
              onClick={() => {
                setDate('');
                setShift('');
                setStatus('');
                setQuery('');
              }}
            >
              Limpiar filtros de reservas
            </button>
          )}
        </div>
        {c.offline && (
          <p role="note">
            Sin conexión: se muestran las reservas consultadas y las acciones
            quedan pausadas.
          </p>
        )}
        {c.error && (
          <p role="alert">No se pudo actualizar la agenda. {c.error}</p>
        )}
        {c.loading && <p role="status">Consultando reservas…</p>}
        {c.data.reservationFetchedAt && (
          <small>
            Última consulta: {dateTime(c.data.reservationFetchedAt)} · hora de
            este equipo, CDMX
          </small>
        )}
        {rows ? (
          <p className="reservation-summary" role="status">
            {selected.length} de {rows.length} reservas consultadas ·
            Confirmadas en esta selección: {confirmed.length} · Personas
            previstas en confirmadas:{' '}
            {confirmed.reduce((sum, row) => sum + row.guests, 0)}
          </p>
        ) : !c.loading && !c.error ? (
          <p role="status">Reservas todavía sin consultar.</p>
        ) : null}
        <div id="reservation-list">
          {groups.map((group) => (
            <section
              className="reservation-day"
              key={group.date || 'unknown'}
              aria-label={dayLabel(group.date)}
            >
              <h3>
                {dayLabel(group.date)}{' '}
                <span>{group.reservations.length} reservas</span>
              </h3>
              <div className="reservation-cards">
                {group.reservations.map((row) => (
                  <article
                    id={'entity-' + row.id}
                    tabIndex={-1}
                    className={
                      'reservation-card' +
                      (c.targetId === row.id ? ' focused-entity' : '')
                    }
                    key={row.id}
                  >
                    <header>
                      <strong>
                        {reservationTime(row.startsAt)}
                        {row.endsAt ? '–' + reservationTime(row.endsAt) : ''}
                      </strong>
                      <span className={'tag ' + row.status}>
                        {(
                          {
                            confirmed: 'Confirmada',
                            arrived: 'Llegada registrada',
                            completed: 'Completada',
                            cancelled: 'Cancelada',
                          } as Record<string, string>
                        )[row.status] || row.status}
                      </span>
                    </header>
                    <h4>{row.name}</h4>
                    <p>
                      <strong>{row.tableLabel}</strong> · {row.guests} personas
                    </p>
                    <p className="reservation-contact">{row.email}</p>
                    <small>Referencia {row.id.slice(0, 8)}</small>
                    {row.status === 'confirmed' && (
                      <div className="actions">
                        {[
                          ['arrived', 'Marcar llegada'],
                          ['cancelled', 'Cancelar reserva'],
                        ].map(([next, label]) => (
                          <button
                            disabled={paused}
                            key={next}
                            onClick={() =>
                              c.setModal({
                                kind: 'reservation-action',
                                reservation: row,
                                action: next as 'arrived' | 'cancelled',
                              })
                            }
                          >
                            {label}
                          </button>
                        ))}
                        <button
                          disabled={paused}
                          onClick={() =>
                            c.setModal({
                              kind: 'reservation',
                              reservation: row,
                            })
                          }
                        >
                          Cambiar horario o mesa
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
          {rows && !c.loading && !selected.length && (
            <p className="empty">
              {rows.length
                ? 'No hay reservas que coincidan con los filtros.'
                : 'No hay reservas registradas en este restaurante.'}
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
