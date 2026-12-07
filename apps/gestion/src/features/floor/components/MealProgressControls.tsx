import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { FloorTable } from '../types';
import { service } from '@/config/navigation';

export function MealProgressControls({
  c,
  table,
  disabled = false,
}: {
  c: Workspace;
  table: FloorTable;
  disabled?: boolean;
}) {
  const visit = table.activeVisit;
  if (!visit || !service(c.session!.user.role)) return null;
  const meal = visit.meal;
  const delivered = table.serviceOrders?.some((row) => row.status === 'served');
  if (!delivered && !meal) return null;
  return (
    <div
      className="meal-progress-controls"
      aria-label="Avance de comida confirmado por personal"
    >
      <span>Observación del personal</span>
      <div className="actions">
        {(
          [
            ['dining', 'Comiendo'],
            ['finishing', 'Terminando'],
            ['unknown', 'Sin confirmar'],
          ] as const
        ).map(([phase, label]) => (
          <button
            key={phase}
            className="secondary"
            aria-pressed={(meal?.phase || 'unknown') === phase}
            disabled={
              disabled ||
              c.offline ||
              c.busy ||
              (phase !== 'unknown' && !delivered)
            }
            onClick={() =>
              void c.run(async () => {
                try {
                  await c.mutate(
                    '/floor-visits/' + visit.id + '/meal',
                    'PATCH',
                    {
                      expectedRevision: meal?.revision || 0,
                      phase,
                    },
                  );
                  c.setToast('Observación guardada · ' + label);
                } catch (error) {
                  c.refresh();
                  throw error;
                }
              })
            }
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
