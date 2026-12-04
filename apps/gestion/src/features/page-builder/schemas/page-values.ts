export const pageLimits = {
  text: 4000,
  title: 200,
} as const;

export class PageDocumentError extends Error {
  readonly path: string;

  constructor(path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = 'PageDocumentError';
    this.path = path;
  }
}

export function requirePageValue(
  value: unknown,
  path: string,
  reason: string,
): asserts value {
  if (!value) throw new PageDocumentError(path, reason);
}

export function readRecord(
  value: unknown,
  path: string,
): Record<string, unknown> {
  requirePageValue(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    path,
    'Se esperaba un objeto.',
  );
  const prototype = Object.getPrototypeOf(value);
  requirePageValue(
    prototype === Object.prototype || prototype === null,
    path,
    'Se esperaba un objeto JSON.',
  );
  return value as Record<string, unknown>;
}

export function allowKeys(
  record: Record<string, unknown>,
  keys: readonly string[],
  path: string,
) {
  for (const key of Object.keys(record)) {
    requirePageValue(
      keys.includes(key),
      `${path}.${key}`,
      'Propiedad no admitida.',
    );
  }
}

export function readText(
  value: unknown,
  path: string,
  limit: number = pageLimits.text,
): string {
  requirePageValue(
    typeof value === 'string' &&
      value.length <= limit &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) &&
      !/<\s*(?:\/?[a-z][^>]*|[!?][^>]*)>/i.test(value),
    path,
    `Se esperaba texto plano de hasta ${limit} caracteres.`,
  );
  return value;
}
