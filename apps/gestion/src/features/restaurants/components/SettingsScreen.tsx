import type { FormEvent } from 'react';
import {
  BookOpen,
  ChevronRight,
  CircleHelp,
  Monitor,
  Store,
  UserRound,
} from 'lucide-react';
import { Panel } from '@/components/ui/Controls';
import { ThemePreference } from '@/components/ui/ThemePreference';
import { labels, manager } from '@/config/navigation';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Restaurant } from '@/types/domain';
import {
  RestaurantIdentityFields,
  RestaurantOperationFields,
} from './ProfileFields';
import { HelpSettings, LegalSettings } from './SettingsResources';

const sections = [
  { id: 'account', label: 'Mi cuenta', Icon: UserRound },
  { id: 'appearance', label: 'Apariencia', Icon: Monitor },
  { id: 'restaurant', label: 'Restaurante', Icon: Store },
  { id: 'help', label: 'Ayuda y soporte', Icon: CircleHelp },
  { id: 'legal', label: 'Términos y privacidad', Icon: BookOpen },
] as const;

function RestaurantSettings({ c }: { c: Workspace }) {
  const restaurant = c.restaurant!;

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
      <form onSubmit={save} className="grid max-w-none gap-6" key={c.rid}>
        <fieldset className="m-0 min-w-0 rounded-xl bg-subtle p-4 sm:p-5">
          <legend className="sr-only">Información pública</legend>
          <h3 className="m-0 mb-4 text-sm font-semibold" aria-hidden="true">
            Información pública
          </h3>
          <div className="form-grid">
            <RestaurantIdentityFields
              profile={restaurant}
              uploadPhoto={c.uploadPhoto}
            />
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input
              name="active"
              type="checkbox"
              defaultChecked={Boolean(restaurant.active)}
            />
            Visible en el directorio al publicar
          </label>
        </fieldset>
        <fieldset className="m-0 min-w-0 rounded-xl bg-subtle p-4 sm:p-5">
          <legend className="sr-only">Horario y atención</legend>
          <h3 className="m-0 mb-4 text-sm font-semibold" aria-hidden="true">
            Horario y atención
          </h3>
          <div className="form-grid">
            <RestaurantOperationFields profile={restaurant} />
          </div>
        </fieldset>
        <div className="flex justify-end">
          <button
            type="submit"
            className="header-control header-primary"
            disabled={c.busy || c.offline}
          >
            Guardar configuración
          </button>
        </div>
      </form>
    </Panel>
  );
}

export function SettingsScreen({ c }: { c: Workspace }) {
  const user = c.session!.user;
  const available = sections.filter(
    ({ id }) => id !== 'restaurant' || (manager(user.role) && c.restaurant),
  );
  const current =
    available.find(({ id }) => id === c.targetId)?.id ?? 'account';
  const account = [
    ['Nombre', user.name],
    ['Correo', user.email],
    ['Rol', labels[user.role]],
    ['Restaurante activo', c.restaurant?.name ?? 'Sin selección'],
  ];

  return (
    <div className="grid min-w-0 items-start gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
      <nav
        aria-label="Secciones de configuración"
        className="grid gap-1 rounded-xl bg-panel p-2 sm:grid-cols-2 md:sticky md:top-32 md:max-h-[calc(100dvh-9rem)] md:grid-cols-1 md:overflow-y-auto md:[scrollbar-width:thin] desktop:top-[5.5rem] desktop:max-h-[calc(100dvh-7rem)]"
      >
        {available.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className="flex min-h-11 w-full items-center gap-2.5 rounded-lg bg-transparent px-3 text-left text-sm text-ink hover:bg-subtle aria-[current=page]:bg-primary-fill aria-[current=page]:font-semibold aria-[current=page]:text-white"
            aria-current={current === id ? 'page' : undefined}
            onClick={() => c.navigate('settings', id)}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{label}</span>
            <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
          </button>
        ))}
      </nav>
      <div
        id={'entity-' + current}
        tabIndex={-1}
        className="grid min-w-0 gap-4"
      >
        {current === 'account' && (
          <Panel title="Mi cuenta">
            <dl className="m-0 grid gap-2 sm:grid-cols-2">
              {account.map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-xl bg-subtle p-4">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="m-0 mt-1 text-sm font-medium wrap-break-word">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
        {current === 'appearance' && (
          <Panel title="Apariencia">
            <div className="grid gap-3 rounded-xl bg-subtle p-4 sm:p-5">
              <ThemePreference />
              <p className="m-0 text-sm text-muted">
                El tema se guarda en este navegador. Sistema sigue la
                preferencia de tu dispositivo.
              </p>
            </div>
          </Panel>
        )}
        {current === 'restaurant' && <RestaurantSettings c={c} />}
        {current === 'help' && <HelpSettings c={c} />}
        {current === 'legal' && <LegalSettings />}
      </div>
    </div>
  );
}
