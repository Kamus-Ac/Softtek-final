import test from 'node:test';
import assert from 'node:assert/strict';
import { orderDocument } from '../apps/gestion/src/features/orders/documents.ts';

const order = (changes = {}) => ({
  id: 'one',
  tableId: 't1',
  tableLabel: 'Mesa 1',
  visitId: 'visit-1',
  revision: 1,
  item: 'Tacos × 2',
  status: 'served',
  notes: 'Sin cebolla',
  totalCents: 31000,
  createdAt: '2026-12-05T12:00:00Z',
  items: [
    {
      id: 'line',
      productId: 'p1',
      name: 'Tacos',
      quantity: 2,
      priceCents: 15500,
      notes: '',
      choices: [],
    },
  ],
  ...changes,
});

test('precuenta usa solo la misma mesa/visita y excluye pagados y cancelados', () => {
  const rows = [
    order(),
    order({ id: 'two' }),
    order({ id: 'paid', status: 'paid' }),
    order({ id: 'cancelled', status: 'cancelled' }),
    order({ id: 'old', visitId: 'old' }),
    order({ id: 'other', tableId: 't2' }),
  ];
  const before = structuredClone(rows);
  const result = orderDocument('bill', 'one', rows);
  assert.deepEqual(
    result.orders.map((saved) => saved.id),
    ['one', 'two'],
  );
  assert.equal(result.totalCents, 62000);
  assert.deepEqual(rows, before);
  assert.equal(orderDocument('bill', 'one', rows.toReversed()).id, result.id);
});

test('comanda conserva el snapshot y comprobante exige pago registrado', () => {
  assert.throws(
    () => orderDocument('receipt', 'one', [order()]),
    /cobro registrado/,
  );
  assert.throws(
    () => orderDocument('bill', 'one', [order({ status: 'paid' })]),
    /pendientes/,
  );
  const paid = order({ status: 'paid', revision: 5 });
  const receipt = orderDocument('receipt', 'one', [paid]);
  assert.equal(receipt.totalCents, 31000);
  assert.equal(receipt.id, 'receipt/one:r5');
  assert.equal(
    orderDocument('command', 'one', [paid]).orders[0].notes,
    'Sin cebolla',
  );
  assert.throws(
    () => orderDocument('command', 'missing', [paid]),
    /disponible/,
  );
});

test('no imprime importes inconsistentes; conserva pedidos anteriores sin líneas', () => {
  assert.throws(
    () => orderDocument('bill', 'one', [order({ totalCents: 1 })]),
    /no coinciden/,
  );
  assert.throws(
    () => orderDocument('command', 'one', [order({ totalCents: -1 })]),
    /no es válido/,
  );
  const invalid = order();
  invalid.items[0].quantity = 0;
  assert.throws(
    () => orderDocument('command', 'one', [invalid]),
    /importes válidos/,
  );
  const legacy = order({ items: [], visitId: null });
  assert.equal(orderDocument('bill', 'one', [legacy]).totalCents, 31000);
});
