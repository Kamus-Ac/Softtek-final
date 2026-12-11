import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Workspace } from '../hooks/use-workspace';
import type { Restaurant } from '@/types/domain';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/Controls';
import { ImageField } from '@/components/ui/ImageField';
import { Notice } from '@/components/ui/Feedback';
import { ProfileFields } from '@/features/restaurants/components/ProfileFields';
import { labels } from '@/config/navigation';
import { errorMessage } from '@/lib/format';
import { managedRoles } from '@/features/users/permissions';
import { TableDetails } from '@/features/floor/components/TableDetails';
import { OrderComposer } from '@/features/orders/components/OrderComposer';
import { ReservationComposer } from '@/features/reservations/components/ReservationComposer';
import { ReservationAction } from '@/features/reservations/components/ReservationAction';

export function WorkspaceModal({ c }: { c: Workspace }) {
  const m = c.modal!;
  const [error, setError] = useState('');
  const close = () => {
    if (!c.busy) c.setModal(null);
  };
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
    'reservation-action': 'Confirmar reserva',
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
              imageUrl: input.imageUrl,
              active: true,
            },
          );
        if (m.kind === 'user') await c.mutate('/users', 'POST', input);
        if (m.kind === 'restaurant') {
          const r = await c.mutate<Restaurant>('/api/restaurants', 'POST', {
            ...input,
            active: true,
            thresholdSeconds: Number(input.thresholdSeconds),
          });
          c.setRestaurants((previous) => [...previous, r]);
          localStorage.setItem('rp-profile-' + r.id, JSON.stringify(r));
          c.selectRestaurant(r.id);
        }
        close();
        if (m.kind === 'table') c.setToast('Mesa guardada en el restaurante');
        if (m.kind === 'product') c.setToast('Producto guardado en el menú');
        if (m.kind === 'user') c.setToast('Cuenta agregada al equipo');
        if (m.kind === 'restaurant') c.setToast('Restaurante creado');
      } catch (error) {
        setError(errorMessage(error));
      }
    });
  }
  if (m.kind === 'reservation')
    return (
      <ReservationComposer
        key={c.base + '/' + (m.reservation?.id || 'new')}
        c={c}
        reservation={m.reservation}
        initialDate={m.date}
      />
    );
  if (m.kind === 'reservation-action')
    return (
      <ReservationAction
        key={m.reservation.id + '/' + m.action}
        c={c}
        reservation={m.reservation}
        action={m.action}
      />
    );
  if (m.kind === 'order') return <OrderComposer c={c} draft={m} />;
  if (m.kind === 'table-detail')
    return <TableDetails key={c.base + '/' + m.table.id} c={c} detail={m} />;
  return (
    <Modal title={titles[m.kind]} close={close}>
      <form onSubmit={(event) => void submit(event)}>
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
            <ImageField
              label="Foto del platillo"
              defaultValue={m.product?.imageUrl ?? ''}
              placeholder="https://… o /platillos/mi-platillo.webp"
              title="Sube una foto, o pega un enlace https:// o una ruta de la web pública como /platillos/mi-platillo.webp. Déjalo vacío para usar el ícono."
              upload={c.uploadPhoto}
            />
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
        {error && (
          <Notice tone="error" title={'No se pudo guardar · ' + titles[m.kind]}>
            {error}
          </Notice>
        )}
        <div className="dialog-actions">
          <button type="button" onClick={close} disabled={c.busy}>
            Cancelar
          </button>
          <button type="submit" className="action-primary" disabled={c.busy}>
            {c.busy ? 'Guardando registro…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
