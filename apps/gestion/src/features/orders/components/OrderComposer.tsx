'use client';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Modal as ModalData, Product } from '@/types/domain';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Modal } from '@/components/ui/Modal';
import { Notice } from '@/components/ui/Feedback';
import { money, errorMessage } from '@/lib/format';
import {
  draftError,
  draftTotal,
  lineUnitCents,
  orderPayload,
  type DraftLine,
} from '../draft';

function OrderSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block min-w-0">
      <select {...props} />
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
    </span>
  );
}

export function OrderComposer({
  c,
  draft,
}: {
  c: Workspace;
  draft: Extract<ModalData, { kind: 'order' }>;
}) {
  const [products, setProducts] = useState(draft.products);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [tableId, setTableId] = useState(
    draft.tableId ||
      draft.tables.find(
        (row) => !row.availability || row.availability === 'ready',
      )?.id ||
      '',
  );
  const [notes, setNotes] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderId: string;
    status: string;
  } | null>(null);
  const sending = useRef(false);
  const alive = useRef(true);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  const readyTable = draft.tables.some(
    (row) =>
      row.id === tableId && (!row.availability || row.availability === 'ready'),
  );
  const close = () => {
    if (!sending.current) c.setModal(null);
  };
  const patch = (key: string, change: Partial<DraftLine>) =>
    setLines((rows) =>
      rows.map((line) => (line.key === key ? { ...line, ...change } : line)),
    );
  const add = (product: Product) =>
    setLines((rows) => [
      ...rows,
      {
        key: crypto.randomUUID(),
        productId: product.id,
        quantity: 1,
        choices: [],
        notes: '',
      },
    ]);
  const shown = products.filter(
    (p) =>
      p.active &&
      (!category || p.category === category) &&
      (p.name + ' ' + p.description)
        .toLocaleLowerCase('es')
        .includes(query.trim().toLocaleLowerCase('es')),
  );
  async function refreshMenu() {
    await c.run(async () => {
      const next = await c.api.request<Product[]>(c.base + '/ordering-menu');
      if (!alive.current) return;
      setProducts((old) => [
        ...next,
        ...old
          .filter((p) => !next.some((row) => row.id === p.id))
          .map((p) => ({ ...p, active: false, orderable: false })),
      ]);
      setError(
        'Catálogo actualizado. Revisa precios y opciones antes de guardar. Se conservan cantidades y notas.',
      );
    });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || c.offline || confirmedOrder) return;
    setError('');
    if (!readyTable) {
      setError('Selecciona una mesa lista.');
      return;
    }
    let payload;
    try {
      payload = orderPayload(tableId, notes, lines, products);
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    sending.current = true;
    controller.current = new AbortController();
    await c.run(async () => {
      try {
        const result = await c.api.request<{ id: string; replayed?: boolean }>(
          c.base + '/orders',
          {
            method: 'POST',
            body: JSON.stringify({ ...payload, clientRequestId: requestId }),
            signal: AbortSignal.any([
              controller.current!.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        if (!alive.current) return;
        c.refresh();
        c.setModal(null);
        c.setToast(
          result.replayed
            ? 'Envío ya registrado · pedido recuperado'
            : 'Pedido enviado a cocina',
        );
      } catch (err) {
        if (!alive.current) return;
        let receipt: { orderId: string; status: string } | null = null;
        try {
          receipt = await c.api.request(
            c.base + '/order-requests/' + requestId,
            {
              signal: AbortSignal.timeout(5000),
            },
          );
        } catch {
          /* Without confirmation keep the same request ID for a safe retry. */
        }
        if (!alive.current) return;
        if (receipt) {
          setConfirmedOrder(receipt);
          c.refresh();
        }
        setError(
          errorMessage(err) +
            (receipt
              ? ' El servidor confirmó este envío. Revisa el pedido registrado antes de crear otro.'
              : ' Se conservó el borrador y su identificador. Volver a confirmar no crea otro pedido con el mismo envío.'),
        );
        throw err;
      } finally {
        sending.current = false;
      }
    });
  }
  return (
    <Modal title="Nuevo pedido" close={close} className="order-composer">
      <form
        className="order-compose-form"
        onSubmit={(event) => void submit(event)}
      >
        <label>
          Mesa
          <OrderSelect
            name="tableId"
            value={tableId}
            onChange={(event) => setTableId(event.target.value)}
            required
            disabled={c.busy}
          >
            <option value="">Seleccionar mesa</option>
            {draft.tables.map((row) => (
              <option
                key={row.id}
                value={row.id}
                disabled={!!row.availability && row.availability !== 'ready'}
              >
                {row.label}
                {row.availability && row.availability !== 'ready'
                  ? ' · No disponible'
                  : ''}
              </option>
            ))}
          </OrderSelect>
        </label>
        <div className="order-compose-columns">
          <section aria-label="Catálogo de platillos" className="order-catalog">
            <h3>Catálogo</h3>
            <div className="order-search">
              <label>
                Buscar platillo
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <label>
                Categoría de platillos
                <OrderSelect
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  <option value="">Todas</option>
                  {[
                    ...new Set(
                      products.filter((p) => p.active).map((p) => p.category),
                    ),
                  ]
                    .sort()
                    .map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                </OrderSelect>
              </label>
            </div>
            <button
              type="button"
              className="secondary"
              disabled={c.busy || c.offline}
              onClick={() => void refreshMenu()}
            >
              Actualizar catálogo
            </button>
            <div className="order-catalog-list">
              {shown.map((p) => (
                <article key={p.id} className="order-product">
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.category}</small>
                    <p>{p.description}</p>
                    <span>Base {money(p.priceCents)}</span>
                    {p.orderable === false && (
                      <p role="note">Sin opciones requeridas disponibles.</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => add(p)}
                    disabled={
                      c.busy || p.orderable === false || lines.length >= 40
                    }
                    aria-label={'Añadir ' + p.name}
                  >
                    Añadir
                  </button>
                </article>
              ))}
              {!shown.length && <p>No hay platillos que coincidan.</p>}
            </div>
          </section>
          <section aria-label="Carrito del pedido" className="order-cart">
            <h3>
              Tu pedido · {lines.length}{' '}
              {lines.length === 1 ? 'línea' : 'líneas'}
            </h3>
            {!lines.length && (
              <p>
                Añade platillos del catálogo. Para preparaciones distintas,
                añade el mismo platillo otra vez.
              </p>
            )}
            <div className="order-cart-lines">
              {lines.map((line, index) => {
                const p = products.find((row) => row.id === line.productId)!;
                const retiredChoices = line.choices.some(
                  (id) =>
                    !p.options?.groups.some((group) =>
                      group.choices.some(
                        (choice) => choice.id === id && choice.active,
                      ),
                    ),
                );
                return (
                  <fieldset key={line.key} className="order-line">
                    <legend>
                      {index + 1}. {p.name}
                    </legend>
                    {(!p.active || p.orderable === false) && (
                      <p role="note">
                        No disponible: retira esta línea o actualiza el
                        catálogo.
                      </p>
                    )}
                    {retiredChoices && (
                      <p role="note">
                        Hay opciones retiradas.{' '}
                        <button
                          type="button"
                          disabled={c.busy}
                          onClick={() => patch(line.key, { choices: [] })}
                        >
                          Limpiar opciones para revisarlas
                        </button>
                      </p>
                    )}
                    <div className="order-line-top">
                      <label>
                        Cantidad · línea {index + 1}
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={99}
                          step={1}
                          required
                          value={line.quantity}
                          disabled={c.busy}
                          onChange={(event) =>
                            patch(line.key, {
                              quantity: Number(event.target.value),
                            })
                          }
                        />
                      </label>
                      <span>{money(lineUnitCents(p, line.choices))} c/u</span>
                      <button
                        type="button"
                        className="secondary"
                        disabled={c.busy}
                        aria-label={'Quitar línea ' + (index + 1)}
                        onClick={() =>
                          setLines((rows) =>
                            rows.filter((row) => row.key !== line.key),
                          )
                        }
                      >
                        Quitar
                      </button>
                    </div>
                    {(p.options?.groups || []).map((group) =>
                      group.kind === 'variant' ? (
                        <label key={group.id}>
                          {group.name} · línea {index + 1}
                          <OrderSelect
                            aria-label={group.name + ' · línea ' + (index + 1)}
                            required={group.minSelections > 0}
                            disabled={c.busy}
                            value={
                              group.choices.find((choice) =>
                                line.choices.includes(choice.id),
                              )?.id || ''
                            }
                            onChange={(event) =>
                              patch(line.key, {
                                choices: [
                                  ...line.choices.filter(
                                    (id) =>
                                      !group.choices.some(
                                        (choice) => choice.id === id,
                                      ),
                                  ),
                                  ...(event.target.value
                                    ? [event.target.value]
                                    : []),
                                ],
                              })
                            }
                          >
                            <option value="">
                              {group.minSelections
                                ? 'Selecciona una variante'
                                : 'Sin variante'}
                            </option>
                            {group.choices
                              .filter((choice) => choice.active)
                              .map((choice) => (
                                <option value={choice.id} key={choice.id}>
                                  {choice.name} · +
                                  {money(choice.priceDeltaCents)}
                                </option>
                              ))}
                          </OrderSelect>
                        </label>
                      ) : (
                        <fieldset className="order-extras" key={group.id}>
                          <legend>
                            {group.name} · elige {group.minSelections}–
                            {group.maxSelections}
                          </legend>
                          {group.choices
                            .filter((choice) => choice.active)
                            .map((choice) => {
                              const checked = line.choices.includes(choice.id);
                              const count = group.choices.filter((row) =>
                                line.choices.includes(row.id),
                              ).length;
                              return (
                                <label key={choice.id}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={
                                      c.busy ||
                                      (!checked && count >= group.maxSelections)
                                    }
                                    onChange={() =>
                                      patch(line.key, {
                                        choices: checked
                                          ? line.choices.filter(
                                              (id) => id !== choice.id,
                                            )
                                          : [...line.choices, choice.id],
                                      })
                                    }
                                  />
                                  {choice.name} · +
                                  {money(choice.priceDeltaCents)}
                                </label>
                              );
                            })}
                        </fieldset>
                      ),
                    )}
                    <label>
                      Notas del platillo · línea {index + 1}
                      <textarea
                        aria-label={'Notas del platillo · línea ' + (index + 1)}
                        rows={2}
                        maxLength={500}
                        value={line.notes}
                        disabled={c.busy}
                        onChange={(event) =>
                          patch(line.key, { notes: event.target.value })
                        }
                      />
                    </label>
                    <strong>
                      Subtotal:{' '}
                      {money(lineUnitCents(p, line.choices) * line.quantity)}
                    </strong>
                  </fieldset>
                );
              })}
            </div>
            <label>
              Notas para cocina
              <textarea
                aria-label="Notas para cocina"
                rows={2}
                maxLength={500}
                value={notes}
                disabled={c.busy}
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>
          </section>
        </div>
        <div className="order-compose-footer">
          {confirmedOrder && (
            <p role="status">
              Envío confirmado · {confirmedOrder.orderId.slice(0, 8)}
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  c.setModal(null);
                  c.navigate('orders', confirmedOrder.orderId);
                }}
              >
                Ver pedido registrado
              </button>
            </p>
          )}
          <div aria-live="polite">
            <strong>
              Total estimado: {money(draftTotal(lines, products))}
            </strong>
            <p>
              Importes en MXN. El servidor verifica precios y disponibilidad
              antes de crear el pedido.
            </p>
          </div>
          {(error || c.offline) && (
            <Notice
              tone={c.offline ? 'warning' : 'error'}
              title={
                c.offline
                  ? 'El pedido sigue en el borrador'
                  : 'Revisa el envío del pedido'
              }
            >
              {error ||
                'Sin conexión: no se puede enviar el pedido. Reconecta para consultar el catálogo y enviarlo.'}
            </Notice>
          )}
          <div className="dialog-actions">
            <button
              type="submit"
              disabled={
                c.busy ||
                c.offline ||
                !lines.length ||
                !readyTable ||
                !!confirmedOrder ||
                !!draftError(lines, products)
              }
            >
              {c.busy ? 'Enviando…' : 'Guardar'}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={c.busy}
              onClick={close}
            >
              Cancelar
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
