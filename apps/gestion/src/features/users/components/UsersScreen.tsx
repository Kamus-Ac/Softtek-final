import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel } from '@/components/ui/Controls';
import { labels } from '@/config/navigation';
export function UsersScreen({ c }: { c: Workspace }) {
  return (
    <Panel
      title="Equipo y permisos"
      actions={
        <button onClick={() => c.setModal({ kind: 'user' })}>+ Usuario</button>
      }
    >
      {c.data.users?.map((u) => (
        <article className="list-row" key={u.id}>
          <div>
            <strong>{u.name}</strong>
            <small>
              {u.email} · {labels[u.role]} ·{' '}
              {u.active ? 'Activo' : 'Desactivado'}
            </small>
          </div>
          {u.active && u.id !== c.session?.user.id ? (
            <button
              disabled={c.busy}
              onClick={() =>
                void c.run(async () => {
                  await c.mutate('/users/' + u.id, 'DELETE');
                })
              }
            >
              Desactivar
            </button>
          ) : null}
        </article>
      ))}
    </Panel>
  );
}
