export const money = (value: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(
    value / 100,
  );
export const when = (value: string) =>
  new Date(value).toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });
export const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(
    new Date(),
  );
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Ocurrió un error inesperado';
export const privateReservationPath = (url: string) => {
  const parsed = new URL(url, 'http://127.0.0.1');
  const legacyToken = parsed.searchParams.get('token');
  if (legacyToken) {
    parsed.searchParams.delete('token');
    if (!new URLSearchParams(parsed.hash.slice(1)).has('token'))
      parsed.hash = new URLSearchParams({ token: legacyToken }).toString();
  }
  return parsed.pathname + parsed.search + parsed.hash;
};
