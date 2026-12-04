import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { restaurantWidgets } from '../apps/gestion/src/features/page-builder/types/restaurant-widgets.ts';

test('Zomak AI usa los tipos y opciones editables de los widgets de PB-05', async () => {
  const manifest = JSON.parse(
    await readFile(
      new URL(
        '../services/src/restaurant_backend/modules/zomak_ai/widget_catalog.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  const catalogue = Object.fromEntries(
    Object.entries(restaurantWidgets).map(([type, widget]) => [
      type,
      {
        label: widget.label,
        fields: Object.fromEntries(
          Object.entries(widget.fields).map(([key, field]) => [
            key,
            {
              initial: field.initial,
              ...('options' in field
                ? { options: field.options.map(({ id }) => id) }
                : {}),
            },
          ]),
        ),
      },
    ]),
  );
  assert.deepEqual(manifest, catalogue);
});
