'use client';
import { useEffect, useId, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Product } from '@/types/domain';
import { errorMessage } from '@/lib/format';

type Profile = {
  revision: number;
  allergens: string[] | null;
  stationLabel: string | null;
  estimatedMinutes: number | null;
};
export function ProductKitchenEditor({
  c,
  product,
  close,
}: {
  c: Workspace;
  product: Product;
  close: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [allergens, setAllergens] = useState('');
  const [station, setStation] = useState('');
  const [minutes, setMinutes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const id = useId(),
    api = c.api,
    base = c.base,
    pid = product.id;
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    api
      .request<Profile>(base + '/products/' + pid + '/kitchen-profile', {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      })
      .then((value) => {
        if (active) {
          setProfile(value);
          setAllergens(value.allergens?.join(', ') || '');
          setStation(value.stationLabel || '');
          setMinutes(value.estimatedMinutes?.toString() || '');
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [api, base, pid, reload]);
  return (
    <Modal
      title={'Ficha de Cocina · ' + product.name}
      className="accounts-dialog kitchen-profile-dialog"
      close={() => {
        if (!busy) close();
      }}
    >
      <p>
        Solo se aplica a pedidos nuevos. Las notas y opciones del pedido siguen
        siendo independientes.
      </p>
      {error && (
        <Notice
          tone="error"
          title={'No se pudo completar la ficha de ' + product.name}
        >
          {error}
        </Notice>
      )}
      {!profile && !error && (
        <LoadingState
          title={'Consultando la ficha de ' + product.name}
          description="Estamos recuperando la estación, el tiempo de preparación y los alérgenos registrados."
          shape="list"
        />
      )}
      {profile && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            setError('');
            void api
              .request<Profile>(
                base + '/products/' + pid + '/kitchen-profile',
                {
                  method: 'PUT',
                  body: JSON.stringify({
                    expectedRevision: profile.revision,
                    allergens:
                      profile.allergens === null
                        ? null
                        : allergens
                            .split(',')
                            .map((value) => value.trim())
                            .filter(Boolean),
                    stationLabel: station.trim() || null,
                    estimatedMinutes: minutes ? Number(minutes) : null,
                  }),
                },
              )
              .then(() => {
                c.refresh();
                c.setToast('Ficha de Cocina guardada para pedidos nuevos');
                close();
              })
              .catch((err) => setError(errorMessage(err)))
              .finally(() => setBusy(false));
          }}
        >
          <fieldset disabled={busy || c.offline}>
            <legend>Declaración del catálogo</legend>
            <label htmlFor={id + '-reviewed'}>
              <input
                id={id + '-reviewed'}
                type="checkbox"
                checked={profile.allergens !== null}
                onChange={(event) =>
                  setProfile({
                    ...profile,
                    allergens: event.target.checked ? [] : null,
                  })
                }
              />{' '}
              Declaración de alérgenos revisada
            </label>
            <label htmlFor={id + '-allergens'}>
              Alérgenos declarados, separados por coma
            </label>
            <input
              id={id + '-allergens'}
              value={allergens}
              disabled={profile.allergens === null}
              onChange={(event) => setAllergens(event.target.value)}
              maxLength={1600}
            />
            <p>
              Sin revisar se guarda como información desconocida. Una lista
              vacía no certifica ausencia de trazas. Incluir las opciones que
              correspondan al platillo.
            </p>
            <label htmlFor={id + '-station'}>Estación de preparación</label>
            <input
              id={id + '-station'}
              value={station}
              onChange={(event) => setStation(event.target.value)}
              maxLength={60}
              placeholder="Sin estación asignada"
            />
            <label htmlFor={id + '-minutes'}>
              Preparación estimada en minutos
            </label>
            <input
              id={id + '-minutes'}
              type="number"
              min={1}
              max={240}
              step={1}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              placeholder="Sin estimación"
            />
          </fieldset>
          <div className="actions">
            <button disabled={busy || c.offline}>
              Guardar ficha de Cocina
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy || c.offline}
              onClick={() => {
                setProfile(null);
                setReload((value) => value + 1);
              }}
            >
              Descartar y consultar ficha
            </button>
          </div>
        </form>
      )}
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={close}
      >
        Cerrar ficha
      </button>
    </Modal>
  );
}
