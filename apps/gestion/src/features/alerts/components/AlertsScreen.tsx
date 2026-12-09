import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel } from '@/components/ui/Controls';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { dateTime } from '@/lib/format';
import { CameraTablesPanel } from '@/features/vision/components/CameraTablesPanel';

const eventTitle: Record<string, string> = {
  table_unattended: 'Mesa sin atender',
  table_attended: 'Mesa atendida',
  table_occupied: 'Mesa ocupada (cámara)',
};

const sourceLabel = (source: string) =>
  source === 'sam2-live' ? 'Cámara en vivo' : source;

const waitLabel = (seconds: number) =>
  seconds >= 60
    ? Math.floor(seconds / 60) + ' min sin atención'
    : seconds + ' segundos';

export function AlertsScreen({ c }: { c: Workspace }) {
  return (
    <>
      {c.session && <CameraTablesPanel api={c.api} base={c.base} />}
      <Panel
        title="Alertas de atención"
        actions={
          <button onClick={c.refreshAlerts} disabled={c.offline}>
            Actualizar
          </button>
        }
      >
        {c.offline ? (
          <Notice title="Alertas sin conexión" tone="warning">
            Conéctate a internet para consultar novedades y reconocer alertas.
          </Notice>
        ) : c.alerts?.error ? (
          <Notice
            title="No se pudieron actualizar las alertas"
            tone="error"
            action={{ label: 'Reintentar alertas', onClick: c.refreshAlerts }}
          >
            {c.alerts.error}
            {c.alerts.events &&
              ' Se muestran los registros de la última consulta disponible.'}
          </Notice>
        ) : (
          !c.alerts?.events && (
            <LoadingState
              title="Consultando alertas de atención"
              description="Estamos revisando los eventos recientes de las mesas."
              shape="list"
            />
          )
        )}
        {c.alerts?.events?.map((v) => (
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
                {eventTitle[v.eventType] || 'Observación de escena'}
              </strong>
              <small>
                {v.tableId || 'Escena'} · {dateTime(v.occurredAt)} ·{' '}
                {v.acknowledgedAt ? 'Reconocida' : v.severity}
              </small>
              <p>
                {v.payload.inference === false
                  ? 'Simulación guiada'
                  : sourceLabel(v.source)}{' '}
                {v.payload.secondsSinceService
                  ? '· ' + waitLabel(Math.round(v.payload.secondsSinceService))
                  : ''}
              </p>
            </div>
            {!v.acknowledgedAt && v.eventType === 'table_unattended' && (
              <button
                className="action-success"
                disabled={c.busy || c.offline}
                onClick={() =>
                  void c.run(async () => {
                    await c.mutate('/vision-events/' + v.id + '/ack');
                    c.refreshAlerts();
                  })
                }
              >
                Reconocer alerta
              </button>
            )}
          </article>
        ))}
        {c.alerts?.events?.length === 0 && !c.alerts.error && !c.offline && (
          <Notice title="Todavía no hay alertas de atención">
            Los avisos sobre mesas que requieran atención aparecerán en esta
            sección.
          </Notice>
        )}
      </Panel>
    </>
  );
}
