import test from 'node:test';
import assert from 'node:assert/strict';
import {
  draftError,
  draftTotal,
  orderPayload,
} from '../apps/gestion/src/features/orders/draft.ts';

const product = {
  id: 'p1',
  name: 'Tacos',
  category: 'Platos',
  description: '',
  active: true,
  priceCents: 12000,
  options: {
    revision: 3,
    groups: [
      {
        id: 'size',
        name: 'Tamaño',
        kind: 'variant',
        minSelections: 1,
        maxSelections: 1,
        choices: [
          { id: 'normal', name: 'Normal', active: true, priceDeltaCents: 0 },
          { id: 'large', name: 'Grande', active: true, priceDeltaCents: 2500 },
        ],
      },
      {
        id: 'extras',
        name: 'Extras',
        kind: 'extra',
        minSelections: 0,
        maxSelections: 1,
        choices: [
          { id: 'cheese', name: 'Queso', active: true, priceDeltaCents: 1000 },
          {
            id: 'retired',
            name: 'Retirado',
            active: false,
            priceDeltaCents: 2000,
          },
        ],
      },
    ],
  },
};
const line = (extra = {}) => ({
  key: 'draft-1',
  productId: 'p1',
  quantity: 2,
  choices: ['large', 'cheese'],
  notes: 'Sin cebolla',
  ...extra,
});
test('borrador conserva preparaciones distintas y genera comprobaciones de precio/revisión', () => {
  const lines = [
    line(),
    line({
      key: 'draft-2',
      quantity: 1,
      choices: ['normal'],
      notes: 'Otra preparación',
    }),
  ];
  assert.equal(draftTotal(lines, [product]), 43000);
  const data = orderPayload('table', 'Nota general', lines, [product]);
  assert.equal(data.items[0].expectedUnitCents, 15500);
  assert.equal(data.items[0].optionsRevision, 3);
  assert.equal(data.items[0].notes, 'Sin cebolla');
  assert.equal(data.items[1].notes, 'Otra preparación');
  assert.equal(data.notes, 'Nota general');
});
test('borrador exige cantidad válida, variantes y opciones disponibles', () => {
  assert.ok(draftError([], [product]));
  for (const change of [
    { quantity: 0 },
    { quantity: 100 },
    { quantity: 1.5 },
    { choices: [] },
    { choices: ['normal', 'large'] },
    { choices: ['retired'] },
    { choices: ['large', 'large'] },
    { notes: 'x'.repeat(501) },
  ])
    assert.ok(draftError([line(change)], [product]));
  assert.ok(draftError([line()], [{ ...product, active: false }]));
  assert.ok(draftError([line()], [{ ...product, orderable: false }]));
  assert.throws(() => orderPayload('', '', [line()], [product]), /mesa/);
});
test('los productos anteriores sin opciones siguen siendo válidos', () => {
  const plain = { ...product, options: undefined };
  const lines = [line({ choices: [] })];
  assert.equal(draftError(lines, [plain]), '');
  assert.equal(draftTotal(lines, [plain]), 24000);
  assert.equal(
    orderPayload('table', '', lines, [plain]).items[0].optionsRevision,
    0,
  );
});
