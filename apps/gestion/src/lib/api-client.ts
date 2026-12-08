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
    headers.set('content-type', 'application/json');
    if (session) headers.set('authorization', 'Bearer ' + session.accessToken);
    let response: Response;
    try {
      response = await fetch(
        (process.env.NEXT_PUBLIC_BETA_API || 'http://127.0.0.1:3150') + path,
        { ...options, headers },
      );
    } catch {
      throw new Error(
        'No se puede conectar con la API. Revisa que esté iniciada.',
      );
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && session && !options.signal?.aborted)
        onUnauthorized();
      const retry = response.headers.get('Retry-After');
      throw new ApiError(
        typeof data.error === 'string' ? data.error : 'Solicitud inválida',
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
      throw new Error(
        'No se puede conectar con la API. Revisa que esté iniciada.',
      );
    }
    if (!response.ok) {
      if (response.status === 401 && session && !signal?.aborted)
        onUnauthorized();
      const data = await response.json().catch(() => ({}));
      throw new ApiError(
        typeof data.error === 'string' ? data.error : 'Solicitud inválida',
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
