import type { Product } from '@/types/domain';
export type DraftLine = {
  key: string;
  productId: string;
  quantity: number;
  choices: string[];
  notes: string;
};
export function lineUnitCents(product: Product, selected: string[]) {
  return (
    product.priceCents +
    (product.options?.groups || [])
      .flatMap((group) => group.choices)
      .filter((choice) => selected.includes(choice.id))
      .reduce((sum, choice) => sum + choice.priceDeltaCents, 0)
  );
}
export function draftError(lines: DraftLine[], products: Product[]) {
  if (!lines.length) return 'Añade al menos un platillo.';
  if (lines.length > 40) return 'El pedido admite hasta 40 líneas.';
  for (const line of lines) {
    const product = products.find((row) => row.id === line.productId);
    if (!product || !product.active || product.orderable === false)
      return 'Hay un platillo no disponible.';
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > 99
    )
      return 'Usa cantidades enteras entre 1 y 99.';
    if (line.notes.length > 500)
      return 'Las notas de cada platillo admiten hasta 500 caracteres.';
    const groups = product.options?.groups || [];
    const active = groups
      .flatMap((group) => group.choices)
      .filter((choice) => choice.active);
    if (
      new Set(line.choices).size !== line.choices.length ||
      line.choices.some((id) => !active.some((choice) => choice.id === id))
    )
      return 'Revisa las opciones no disponibles o repetidas.';
    for (const group of groups) {
      const count = group.choices.filter((choice) =>
        line.choices.includes(choice.id),
      ).length;
      if (count < group.minSelections || count > group.maxSelections)
        return product.name + ': revisa ' + group.name + '.';
    }
  }
  return '';
}
export function draftTotal(lines: DraftLine[], products: Product[]) {
  return lines.reduce((sum, line) => {
    const product = products.find((row) => row.id === line.productId);
    return (
      sum + (product ? lineUnitCents(product, line.choices) * line.quantity : 0)
    );
  }, 0);
}
export function orderPayload(
  tableId: string,
  notes: string,
  lines: DraftLine[],
  products: Product[],
) {
  const error = draftError(lines, products);
  if (error) throw new Error(error);
  if (!tableId) throw new Error('Selecciona una mesa lista.');
  if (draftTotal(lines, products) > 2_147_483_647)
    throw new Error('El total supera el límite permitido.');
  return {
    tableId,
    notes,
    items: lines.map((line) => {
      const product = products.find((row) => row.id === line.productId)!;
      return {
        productId: line.productId,
        quantity: line.quantity,
        choices: line.choices,
        notes: line.notes,
        optionsRevision: product.options?.revision || 0,
        expectedUnitCents: lineUnitCents(product, line.choices),
      };
    }),
  };
}
