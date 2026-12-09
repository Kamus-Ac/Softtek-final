'use client';
import { useEffect, useState } from 'react';
import type {
  Product,
  ProductOptionGroup,
  ProductOptions,
} from '@/types/domain';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Modal } from '@/components/ui/Modal';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { errorMessage } from '@/lib/format';

const id = () => crypto.randomUUID().slice(0, 8);
export function ProductOptionsEditor({
  c,
  product,
  close,
}: {
  c: Workspace;
  product: Product;
  close: () => void;
}) {
  const [groups, setGroups] = useState<ProductOptionGroup[]>([]);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const api = c.api;
  const path = c.base + '/products/' + product.id + '/options';
  useEffect(() => {
    const controller = new AbortController();
    void api
      .request<ProductOptions>(path, { signal: controller.signal })
      .then((data) => {
        setGroups(data.groups);
        setRevision(data.revision);
        setLoaded(true);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorMessage(err));
      });
    return () => controller.abort();
  }, [api, path]);
  const patch = (gid: string, change: Partial<ProductOptionGroup>) =>
    setGroups((rows) =>
      rows.map((group) => (group.id === gid ? { ...group, ...change } : group)),
    );
  const addGroup = (kind: 'variant' | 'extra') =>
    setGroups((rows) => [
      ...rows,
      {
        id: id(),
        name: kind === 'variant' ? 'Variante' : 'Extras',
        kind,
        minSelections: kind === 'variant' ? 1 : 0,
        maxSelections: 1,
        choices: [{ id: id(), name: '', priceDeltaCents: 0, active: true }],
      },
    ]);
  async function reload() {
    await c.run(async () => {
      const data = await api.request<ProductOptions>(path);
      setGroups(data.groups);
      setRevision(data.revision);
      setLoaded(true);
      setError('');
    });
  }
  return (
    <Modal
      title={'Opciones · ' + product.name}
      close={() => {
        if (!c.busy) close();
      }}
      className="product-options-editor"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setError('');
          void c.run(async () => {
            try {
              await c.mutate('/products/' + product.id + '/options', 'PUT', {
                expectedRevision: revision,
                groups,
              });
              c.setToast('Opciones guardadas');
              close();
            } catch (err) {
              setError(errorMessage(err));
              throw err;
            }
          });
        }}
      >
        <p>
          Los importes son adicionales al precio base, por unidad. Los pedidos
          existentes conservan sus opciones y precios.
        </p>
        <p>
          Revisión {revision}. Un grupo obligatorio sin opciones activas impide
          pedir el platillo.
        </p>
        {!loaded && !error && (
          <LoadingState
            title={'Consultando variantes y extras de ' + product.name}
            shape="list"
          />
        )}
        {groups.map((group, index) => (
          <fieldset className="options-group" key={group.id}>
            <legend>
              {group.kind === 'variant' ? 'Variante' : 'Extras'} · {index + 1}
            </legend>
            <label>
              Nombre del grupo · {index + 1}
              <input
                required
                maxLength={80}
                value={group.name}
                disabled={c.busy}
                onChange={(event) =>
                  patch(group.id, { name: event.target.value })
                }
              />
            </label>
            <label className="order-checkbox">
              <input
                type="checkbox"
                checked={group.minSelections > 0}
                disabled={c.busy}
                onChange={(event) =>
                  patch(group.id, {
                    minSelections: event.target.checked ? 1 : 0,
                  })
                }
              />
              Grupo obligatorio · {index + 1}
            </label>
            {group.kind === 'extra' && (
              <label>
                Máximo de extras · {index + 1}
                <input
                  type="number"
                  min={1}
                  max={group.choices.length}
                  required
                  value={group.maxSelections}
                  disabled={c.busy}
                  onChange={(event) =>
                    patch(group.id, {
                      maxSelections: Number(event.target.value),
                    })
                  }
                />
              </label>
            )}
            {group.choices.map((choice, option) => (
              <div className="options-choice" key={choice.id}>
                <label>
                  Opción {index + 1}.{option + 1}
                  <input
                    required
                    maxLength={80}
                    value={choice.name}
                    disabled={c.busy}
                    onChange={(event) =>
                      patch(group.id, {
                        choices: group.choices.map((row) =>
                          row.id === choice.id
                            ? { ...row, name: event.target.value }
                            : row,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  Adicional en pesos {index + 1}.{option + 1}
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    step="0.01"
                    required
                    value={choice.priceDeltaCents / 100}
                    disabled={c.busy}
                    onChange={(event) =>
                      patch(group.id, {
                        choices: group.choices.map((row) =>
                          row.id === choice.id
                            ? {
                                ...row,
                                priceDeltaCents: Math.round(
                                  Number(event.target.value) * 100,
                                ),
                              }
                            : row,
                        ),
                      })
                    }
                  />
                </label>
                <label className="order-checkbox">
                  <input
                    type="checkbox"
                    checked={choice.active}
                    disabled={c.busy}
                    onChange={(event) =>
                      patch(group.id, {
                        choices: group.choices.map((row) =>
                          row.id === choice.id
                            ? { ...row, active: event.target.checked }
                            : row,
                        ),
                      })
                    }
                  />
                  Disponible {index + 1}.{option + 1}
                </label>
                <button
                  type="button"
                  className="secondary"
                  disabled={c.busy || group.choices.length === 1}
                  onClick={() => {
                    const choices = group.choices.filter(
                      (row) => row.id !== choice.id,
                    );
                    patch(group.id, {
                      choices,
                      maxSelections: Math.min(
                        group.maxSelections,
                        choices.length,
                      ),
                    });
                  }}
                >
                  Quitar opción {index + 1}.{option + 1}
                </button>
              </div>
            ))}
            <div className="actions">
              <button
                type="button"
                className="secondary"
                disabled={c.busy || group.choices.length >= 20}
                onClick={() =>
                  patch(group.id, {
                    choices: [
                      ...group.choices,
                      { id: id(), name: '', priceDeltaCents: 0, active: true },
                    ],
                  })
                }
              >
                Añadir opción al grupo {index + 1}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={c.busy}
                onClick={() =>
                  setGroups((rows) => rows.filter((row) => row.id !== group.id))
                }
              >
                Quitar grupo {index + 1}
              </button>
            </div>
          </fieldset>
        ))}
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={!loaded || c.busy || groups.length >= 8}
            onClick={() => addGroup('variant')}
          >
            Añadir variante
          </button>
          <button
            type="button"
            className="secondary"
            disabled={!loaded || c.busy || groups.length >= 8}
            onClick={() => addGroup('extra')}
          >
            Añadir extras
          </button>
        </div>
        {error && (
          <Notice
            tone="error"
            title={
              'No se pudieron cargar o guardar las opciones de ' + product.name
            }
          >
            {error}
          </Notice>
        )}
        <button
          type="button"
          className="secondary"
          disabled={c.busy}
          onClick={() => void reload()}
        >
          {loaded
            ? 'Descartar borrador y recargar opciones'
            : 'Reintentar carga'}
        </button>
        <div className="dialog-actions">
          <button type="submit" disabled={!loaded || c.busy || c.offline}>
            Guardar opciones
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
      </form>
    </Modal>
  );
}
