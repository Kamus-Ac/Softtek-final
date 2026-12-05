import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accountsError,
  accountTotal,
} from '../apps/gestion/src/features/orders/accounts.ts';

test('repartir cuentas conserva unidades completas y calcula con el precio vendido', () => {
  const lines = [
    { id: 'line', name: 'Platillo', quantity: 2, priceCents: 15500 },
  ];
  const account = (id, quantity) => ({
    id,
    label: id,
    lines: [{ itemId: 'line', quantity }],
  });
  assert.equal(
    accountsError([account('Ana', 1), account('Luis', 1)], lines),
    '',
  );
  assert.equal(accountTotal(account('Ana', 1), lines), 15500);
  assert.match(
    accountsError([account('Ana', 2), account('Luis', 1)], lines),
    /exactamente 2/,
  );
  assert.match(accountsError([account('Ana', 1)], lines), /exactamente 2/);
  assert.match(accountsError([account('Ana', 1.5)], lines), /enteras/);
  assert.match(accountsError([account(' ', 2)], lines), /nombre/);
});
