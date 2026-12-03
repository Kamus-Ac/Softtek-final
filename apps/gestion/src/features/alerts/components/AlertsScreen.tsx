import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel, Empty } from '@/components/ui/Controls';
import { dateTime } from '@/lib/format';
export function AlertsScreen({ c }: { c: Workspace }) {
  return (
    <Panel
      title="Alertas de atención"
      actions={<button onClick={c.refresh}>Actualizar</button>}
    >
      {c.data.events?.map((v) => (
        <article
          id={'entity-' + v.id}
          tabIndex={-1}
          className={
            'list-row' + (c.targetId === v.id ? ' focused-entity' : '')
          }
          key={v.id}
        >
          <div>
            <strong>
              {v.eventType === 'table_unattended'
                ? 'Mesa sin atender'
                : 'Observación de escena'}
            </strong>
            <small>
              {v.tableId || 'Escena'} · {dateTime(v.occurredAt)} ·{' '}
              {v.acknowledgedAt ? 'Reconocida' : v.severity}
            </small>
            <p>
              {v.payload.inference === false ? 'Simulación guiada' : v.source}{' '}
              {v.payload.secondsSinceService
                ? '· ' + v.payload.secondsSinceService + ' segundos'
                : ''}
            </p>
          </div>
          {!v.acknowledgedAt && v.eventType === 'table_unattended' && (
            <button
              disabled={c.busy}
              onClick={() =>
                void c.run(async () => {
                  await c.mutate('/vision-events/' + v.id + '/ack');
                })
              }
            >
              Reconocer alerta
            </button>
          )}
        </article>
      ))}
      {!c.data.events?.length && <Empty />}
    </Panel>
  );
}
