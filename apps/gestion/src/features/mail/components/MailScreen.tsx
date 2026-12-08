import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel } from '@/components/ui/Controls';
import { dateTime } from '@/lib/format';
export function MailScreen({ c }: { c: Workspace }) {
  return (
    <Panel title="Bandeja de correos">
      <p className="note">Registro de mensajes generados por el sistema.</p>
      {c.data.mail?.map((m) => (
        <article className="mail" key={m.id}>
          <strong>{m.subject}</strong>
          <small>
            Para: {m.recipient} · {dateTime(m.createdAt)}
          </small>
          <p>{m.body}</p>
        </article>
      ))}
    </Panel>
  );
}
