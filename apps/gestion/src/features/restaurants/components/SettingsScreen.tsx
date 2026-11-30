import type { FormEvent } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Restaurant } from '@/types/domain';
import { Panel } from '@/components/ui/Controls';
import { ProfileFields } from './ProfileFields';
export function SettingsScreen({ c }: { c: Workspace }) {
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    void c.run(async () => {
      const updated = await c.mutate<Restaurant>(c.base, 'PATCH', {
        ...input,
        active: input.active === 'on',
        thresholdSeconds: Number(input.thresholdSeconds),
      });
      c.setRestaurants(
        c.restaurants.map((r) => (r.id === updated.id ? updated : r)),
      );
      localStorage.setItem('rp-profile-' + updated.id, JSON.stringify(updated));
      c.setToast('Configuración guardada');
    });
  }
  return (
    <Panel title="Perfil del restaurante">
      <form onSubmit={save} className="form-grid" key={c.rid}>
        <ProfileFields profile={c.restaurant} />
        <label>
          <input
            name="active"
            type="checkbox"
            defaultChecked={Boolean(c.restaurant?.active)}
          />{' '}
          Visible en el directorio al publicar
        </label>
        <button disabled={c.busy}>Guardar configuración</button>
      </form>
    </Panel>
  );
}
