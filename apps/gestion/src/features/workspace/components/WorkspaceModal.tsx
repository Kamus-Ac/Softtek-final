import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Workspace } from '../hooks/use-workspace';
import type { Table, Restaurant } from '@/types/domain';
import { Modal } from '@/components/ui/Modal';
import { Field, Status } from '@/components/ui/Controls';
import { ProfileFields } from '@/features/restaurants/components/ProfileFields';
import { manager, service, labels } from '@/config/navigation';
import { localDate, money, errorMessage } from '@/lib/format';
import { TableVisitPanel } from '@/features/floor/components/TableVisitPanel';
import { managedRoles } from '@/features/users/permissions';

export function WorkspaceModal({ c }: { c: Workspace }) {
  const m = c.modal!;
  const [error, setError] = useState('');
  const [available, setAvailable] = useState<Table[]>([]);
  const close = () => c.setModal(null);
  const role = c.session!.user.role;
  const hasOwner = c.data.users?.some(
    (user) => user.role === 'owner' && user.active,
  );
  const titles = {
    'table-detail': 'Mesa',
    table: 'Mesa',
    product: 'Producto',
    order: 'Nuevo pedido',
    reservation: 'Nueva reserva',
    user: 'Nuevo integrante',
    restaurant: 'Nuevo restaurante',
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    await c.run(async () => {
      try {
        if (m.kind === 'table')
          await c.mutate(
            '/tables' + (m.table ? '/' + m.table.id : ''),
            m.table ? 'PATCH' : 'POST',
            { ...input, seats: Number(input.seats) },
          );
        if (m.kind === 'product')
          await c.mutate(
            '/products' + (m.product ? '/' + m.product.id : ''),
            m.product ? 'PATCH' : 'POST',
            {
              name: input.name,
              category: input.category,
              description: input.description,
              priceCents: Math.round(Number(input.price) * 100),
              active: true,
            },
          );
        if (m.kind === 'order')
          await c.mutate('/orders', 'POST', {
            tableId: input.tableId,
            notes: input.notes,
            items: m.products
              .map((p) => ({
                productId: p.id,
                quantity: Number(input['qty_' + p.id]),
              }))
              .filter((p) => p.quantity > 0),
          });
        if (m.kind === 'reservation') {
          if (!input.tableId)
            throw new Error('Consulta y selecciona una mesa disponible');
          await c.mutate('/reservations', 'POST', {
            ...input,
            guests: Number(input.guests),
            consent: input.consent === 'on',
          });
        }
        if (m.kind === 'user') await c.mutate('/users', 'POST', input);
        if (m.kind === 'restaurant') {
          const r = await c.mutate<Restaurant>('/api/restaurants', 'POST', {
            ...input,
            active: true,
            thresholdSeconds: Number(input.thresholdSeconds),
          });
          c.setRestaurants(
            await c.api.request<Restaurant[]>('/api/restaurants'),
          );
          localStorage.setItem('rp-profile-' + r.id, JSON.stringify(r));
          c.selectRestaurant(r.id);
        }
        close();
        c.setToast('Cambios guardados');
      } catch (error) {
        setError(errorMessage(error));
        throw error;
      }
    });
  }
  async function availability(form: HTMLFormElement) {
    const input = Object.fromEntries(new FormData(form));
    setError('');
    try {
      setAvailable(
        await c.api.request<Table[]>(
          '/public/restaurants/' +
            c.restaurant!.slug +
            '/availability?' +
            new URLSearchParams({
              date: String(input.date),
              time: String(input.time),
              guests: String(input.guests),
            }),
        ),
      );
    } catch (error) {
      setError(errorMessage(error));
    }
  }
  if (m.kind === 'table-detail')
    return (
      <Modal title={m.table.label} close={close}>
        <p>
          <Status value={m.table.status} /> · {m.table.seats} personas
        </p>
        <p>
          Total pendiente:{' '}
          {money(m.orders.reduce((n, o) => n + o.totalCents, 0))}
        </p>
        <TableVisitPanel c={c} tableId={m.table.id} />
        {m.orders.map((o) => (
          <p key={o.id}>
            {o.item} · {labels[o.status]}
          </p>
        ))}
        <div className="actions">
          {service(c.session!.user.role) && (
            <>
              {(m.table.status === 'free'
                ? [['occupy', 'Ocupar mesa']]
                : [
                    ['request-bill', 'Solicitar cuenta'],
                    ['checkout', 'Registrar cobro y liberar'],
                  ]
              ).map(([action, label]) => (
                <button
                  key={action}
                  disabled={
                    c.busy ||
                    (action === 'occupy' &&
                      !!m.table.availability &&
                      m.table.availability !== 'ready')
                  }
                  onClick={() =>
                    void c.run(async () => {
                      const result = await c.mutate<{
                        totalCents?: number;
                        paymentMode?: string;
                      }>('/tables/' + m.table.id + '/' + action);
                      close();
                      c.setToast(
                        result.paymentMode
                          ? 'Cobro demo registrado: ' +
                              money(result.totalCents || 0)
                          : 'Mesa actualizada',
                      );
                    })
                  }
                >
                  {label}
                </button>
              ))}
              <button
                disabled={
                  c.busy ||
                  (!!m.table.availability && m.table.availability !== 'ready')
                }
                onClick={() => void c.run(() => c.newOrder(m.table.id))}
              >
                Tomar pedido
              </button>
            </>
          )}
          {manager(c.session!.user.role) && (
            <>
              <button
                onClick={() => c.setModal({ kind: 'table', table: m.table })}
              >
                Editar mesa
              </button>
              <button
                disabled={c.busy}
                onClick={() =>
                  void c.run(async () => {
                    await c.mutate('/tables/' + m.table.id, 'DELETE');
                    close();
                  })
                }
              >
                Retirar mesa
              </button>
            </>
          )}
          <button onClick={close}>Cerrar</button>
        </div>
      </Modal>
    );
  return (
    <Modal title={titles[m.kind]} close={close}>
      <form
        onSubmit={(event) => void submit(event)}
        onChange={(event) => {
          if (
            ['date', 'time', 'guests'].includes(
              event.target instanceof HTMLInputElement ||
                event.target instanceof HTMLSelectElement
                ? event.target.name
                : '',
            )
          )
            setAvailable([]);
        }}
      >
        {m.kind === 'table' && (
          <>
            <Field
              label="Nombre"
              name="label"
              defaultValue={m.table?.label}
              required
            />
            <Field
              label="Capacidad"
              name="seats"
              type="number"
              defaultValue={m.table?.seats || 4}
              min="1"
              max="30"
              required
            />
          </>
        )}
        {m.kind === 'product' && (
          <>
            <Field
              label="Nombre"
              name="name"
              defaultValue={m.product?.name}
              required
            />
            <Field
              label="Categoría"
              name="category"
              defaultValue={m.product?.category || 'Platillos'}
              required
            />
            <Field
              label="Descripción"
              name="description"
              defaultValue={m.product?.description}
            />
            <Field
              label="Precio en pesos"
              name="price"
              type="number"
              defaultValue={(m.product?.priceCents || 0) / 100}
              min="0"
              step="0.01"
              required
            />
          </>
        )}
        {m.kind === 'order' && (
          <>
            <label>
              Mesa
              <select name="tableId" defaultValue={m.tableId}>
                {m.tables.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            {m.products.map((p) => (
              <Field
                label={p.name + ' · ' + money(p.priceCents)}
                name={'qty_' + p.id}
                type="number"
                defaultValue="0"
                min="0"
                max="99"
                key={p.id}
              />
            ))}
            <Field label="Notas para cocina" name="notes" />
          </>
        )}
        {m.kind === 'reservation' && (
          <>
            <Field
              label="Fecha"
              name="date"
              type="date"
              defaultValue={localDate()}
              required
            />
            <Field
              label="Hora"
              name="time"
              type="time"
              defaultValue="14:00"
              required
            />
            <Field
              label="Personas"
              name="guests"
              type="number"
              defaultValue="2"
              min="1"
              max="30"
              required
            />
            <button
              type="button"
              onClick={(event) => void availability(event.currentTarget.form!)}
            >
              Consultar mesas
            </button>
            <label>
              Mesa disponible
              <select name="tableId" required>
                {available.length ? (
                  available.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.label} · {t.seats} personas
                    </option>
                  ))
                ) : (
                  <option value="">Primero consulta disponibilidad</option>
                )}
              </select>
            </label>
            <Field label="Nombre del cliente" name="name" required />
            <Field
              label="Correo de confirmación"
              name="email"
              type="email"
              required
            />
            <label>
              <input name="consent" type="checkbox" required /> El cliente
              acepta usar sus datos para gestionar esta reserva.
            </label>
          </>
        )}
        {m.kind === 'user' && (
          <>
            <Field label="Nombre" name="name" required />
            <Field label="Correo" name="email" type="email" required />
            <Field
              label="Contraseña"
              name="password"
              type="password"
              minLength={8}
              required
            />
            <label>
              Rol
              <select name="role" required>
                {managedRoles(role)
                  .filter((option) => option !== 'owner' || !hasOwner)
                  .map((option) => (
                    <option key={option} value={option}>
                      {labels[option]}
                    </option>
                  ))}
              </select>
            </label>
            {role === 'platform_admin' && hasOwner && (
              <p>Este restaurante ya tiene un propietario activo.</p>
            )}
          </>
        )}
        {m.kind === 'restaurant' && <ProfileFields />}
        <p className="form-error" role="alert">
          {error}
        </p>
        <div className="dialog-actions">
          <button type="button" onClick={close}>
            Cancelar
          </button>
          <button type="submit" disabled={c.busy}>
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}
