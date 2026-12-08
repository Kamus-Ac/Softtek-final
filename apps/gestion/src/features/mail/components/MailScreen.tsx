import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Panel } from '@/components/ui/Controls';
import { Notice } from '@/components/ui/Feedback';
import { dateTime } from '@/lib/format';
export function MailScreen({ c }: { c: Workspace }) {
  return (
    <Panel title="Bandeja de correos">
      <p className="note">Registro de mensajes generados por el sistema.</p>
      {c.data.mail?.length === 0 && (
        <Notice title="La bandeja está vacía">
          Aquí aparecerán los mensajes generados por el restaurante, como las
          confirmaciones de reserva.
        </Notice>
      )}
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
