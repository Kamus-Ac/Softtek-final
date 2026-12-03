import { useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel, Status, Field, Empty } from '@/components/ui/Controls';
import { dateTime } from '@/lib/format';
export function ReservationsScreen({ c }: { c: Workspace }) {
  const [date, setDate] = useState('');
  const list =
    c.data.reservations?.filter(
      (r) =>
        !date ||
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Mexico_City',
        }).format(new Date(r.startsAt)) === date,
    ) || [];
  return (
    <Panel
      title="Reservas"
      actions={
        <>
          <button onClick={() => c.setModal({ kind: 'reservation' })}>
            + Reserva
          </button>
          <button onClick={c.refresh}>Actualizar</button>
        </>
      }
    >
      <Field
        label="Filtrar por fecha"
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <div id="reservation-list">
        {list.map((r) => (
          <article
            id={'entity-' + r.id}
            tabIndex={-1}
            className={
              'list-row' + (c.targetId === r.id ? ' focused-entity' : '')
            }
            key={r.id}
          >
            <div>
              <strong>
                {r.name} · {r.tableLabel}
              </strong>
              <small>
                {dateTime(r.startsAt)} · {r.guests} personas · {r.email}
              </small>
              <Status value={r.status} />
            </div>
            {r.status === 'confirmed' && (
              <div className="actions">
                {[
                  ['arrived', 'Marcar llegada'],
                  ['cancelled', 'Cancelar reserva'],
                ].map(([status, label]) => (
                  <button
                    disabled={c.busy}
                    key={status}
                    onClick={() =>
                      void c.run(async () => {
                        await c.mutate('/reservations/' + r.id, 'PATCH', {
                          status,
                        });
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </article>
        ))}
        {!list.length && <Empty />}
      </div>
    </Panel>
  );
}
