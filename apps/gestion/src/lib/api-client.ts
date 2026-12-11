import type { Session } from '../types/domain.ts';

export class ApiError extends Error {
  status: number;
  code?: string;
  retryAfter?: number;
  constructor(
    message: string,
    status: number,
    code?: string,
    retryAfter?: number,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export class ApiConnectionError extends Error {
  constructor() {
    super('No se puede conectar con la API');
  }
}

function responseMessage(status: number, reading: boolean) {
  if (status === 401)
    return 'Tu sesión ya no está vigente. Inicia sesión para continuar.';
  if (status === 403)
    return 'Tu rol no tiene permiso para realizar esta acción.';
  if (status === 404)
    return 'El registro solicitado ya no está disponible. Actualiza la sección.';
  if (status === 409)
    return 'El registro cambió desde la última consulta. Actualiza antes de continuar.';
  if (status === 429)
    return 'Hay demasiadas solicitudes. Espera unos segundos antes de volver a intentarlo.';
  if (status >= 500)
    return reading
      ? 'El servicio no pudo responder a esta consulta.'
      : 'El servicio no confirmó el resultado. Consulta el registro antes de repetir la acción.';
  return 'El servicio no aceptó la solicitud. Revisa los datos y vuelve a intentarlo.';
}

export function createApiClient({
  getSession,
  onUnauthorized = () => {},
}: {
  getSession: () => Session | null;
  onUnauthorized?: () => void;
}) {
  async function request<T>(
    path: string,
    options: RequestInit = {},
  ): Promise<T> {
    const session = getSession();
    const headers = new Headers(options.headers);
    // Las subidas de fotos envían su propio tipo (image/webp…).
    if (!headers.has('content-type'))
      headers.set('content-type', 'application/json');
    if (session) headers.set('authorization', 'Bearer ' + session.accessToken);
    const reading =
      !options.method || ['GET', 'HEAD'].includes(options.method.toUpperCase());
    const signal = reading
      ? AbortSignal.any([
          AbortSignal.timeout(15000),
          ...(options.signal ? [options.signal] : []),
        ])
      : options.signal;
    let response: Response;
    try {
      response = await fetch(
        (process.env.NEXT_PUBLIC_BETA_API || 'http://127.0.0.1:3150') + path,
        { ...options, headers, signal },
      );
    } catch {
      if (signal?.aborted) throw signal.reason;
      throw new ApiConnectionError();
    }
    const data =
      response.status === 204
        ? {}
        : await response.json().catch(() => {
            if (signal?.aborted) throw signal.reason;
            if (response.ok)
              throw new Error(
                'El servicio devolvió información que no se pudo leer. Consulta el estado de la sección antes de repetir la acción.',
              );
            return {};
          });
    if (!response.ok) {
      if (response.status === 401 && session && !signal?.aborted)
        onUnauthorized();
      const retry = response.headers.get('Retry-After');
      throw new ApiError(
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : responseMessage(response.status, reading),
        response.status,
        typeof data.code === 'string' ? data.code : undefined,
        retry && /^\d{1,10}$/.test(retry) ? Number(retry) : undefined,
      );
    }
    return data as T;
  }
  /** Descarga binaria autenticada (p. ej. un MP4 de Grabaciones). */
  async function blob(path: string, signal?: AbortSignal): Promise<Blob> {
    const session = getSession();
    const headers = new Headers();
    if (session) headers.set('authorization', 'Bearer ' + session.accessToken);
    let response: Response;
    try {
      response = await fetch(
        (process.env.NEXT_PUBLIC_BETA_API || 'http://127.0.0.1:3150') + path,
        { headers, signal, cache: 'no-store' },
      );
    } catch {
      if (signal?.aborted) throw signal.reason;
      throw new ApiConnectionError();
    }
    if (!response.ok) {
      if (response.status === 401 && session && !signal?.aborted)
        onUnauthorized();
      const data = await response.json().catch(() => ({}));
      throw new ApiError(
        typeof data.error === 'string' && data.error.trim()
          ? data.error
          : responseMessage(response.status, true),
        response.status,
      );
    }
    return response.blob();
  }
  return {
    request,
    blob,
    post: <T>(path: string, data: unknown = {}) =>
      request<T>(path, { method: 'POST', body: JSON.stringify(data) }),
  };
}
