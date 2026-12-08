import type { Accounts } from '../accounts';
import { money } from '@/lib/format';

export function AccountAuditDetails({
  event,
}: {
  event: Accounts['events'][number];
}) {
  const detail = event.details;
  if (!detail) return null;
  return (
    <details className="account-audit-detail">
      <summary>Detalle del cambio</summary>
      {(
        [
          ['Antes', detail.before],
          ['Después', detail.after],
        ] as const
      ).map(
        ([label, groups]) =>
          groups && (
            <section key={label}>
              <h5>{label}</h5>
              {groups.map((group) => (
                <div key={group.id}>
                  <strong>{group.label}</strong>
                  <ul>
                    {group.lines.map((entry) => {
                      const line = detail.lines?.find(
                        (saved) => saved.id === entry.itemId,
                      );
                      return (
                        <li key={entry.itemId}>
                          {entry.quantity} × {line?.name || entry.itemId}
                          {line
                            ? ' · ' +
                              money(line.priceCents) +
                              ' por unidad al vender'
                            : ''}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          ),
      )}
      {detail.orderId && (
        <dl>
          <dt>Pedido</dt>
          <dd>{detail.orderId}</dd>
          <dt>Mesa de origen</dt>
          <dd>{detail.fromTableLabel || detail.fromTableId}</dd>
          <dt>Visita de origen</dt>
          <dd>{detail.fromVisitId}</dd>
          <dt>Mesa de destino</dt>
          <dd>{detail.toTableLabel || detail.toTableId}</dd>
          <dt>Visita de destino</dt>
          <dd>{detail.toVisitId}</dd>
          {detail.totalCents !== undefined && (
            <>
              <dt>Total conservado</dt>
              <dd>{money(detail.totalCents)}</dd>
            </>
          )}
        </dl>
      )}
      {detail.amountCents !== undefined && (
        <p>Importe registrado: {money(detail.amountCents)}</p>
      )}
      {!!detail.entryIds?.length && (
        <p>Movimientos: {detail.entryIds.join(' · ')}</p>
      )}
      {detail.entryId && <p>Movimiento: {detail.entryId}</p>}
      {detail.originalEntryId && (
        <p>Abono original: {detail.originalEntryId}</p>
      )}
    </details>
  );
}
