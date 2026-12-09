import { ApiConnectionError } from './api-client';

export const money = (cents: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(
    cents / 100,
  );
export const dateTime = (value: string) =>
  new Date(value).toLocaleString('es-MX', { timeZone: 'America/Mexico_City' });
export const localDate = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(
    new Date(),
  );
export function errorMessage(error: unknown) {
  if (error instanceof ApiConnectionError)
    return 'No se pudo contactar con el servicio. Comprueba tu conexión.';
  if (error instanceof Error && error.name === 'TimeoutError')
    return 'El servicio tardó demasiado en responder.';
  return error instanceof Error && error.message.trim()
    ? error.message
    : 'No se recibió una respuesta que confirme el resultado. Consulta el estado del registro antes de repetir la acción.';
}
