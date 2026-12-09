import 'server-only';
import type {
  Restaurant,
  PublishedPage,
  AvailableTable,
  LiveFloor,
} from '@/types/domain';

export class PublicApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
async function get<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(
      (process.env.BETA_API_URL || 'http://127.0.0.1:3150') + path,
      { cache: 'no-store', signal: AbortSignal.timeout(5000) },
    );
  } catch {
    throw new PublicApiError(
      'El servicio no está disponible temporalmente. Intenta de nuevo en unos instantes.',
      503,
    );
  }
  if (!response.ok)
    throw new PublicApiError(
      response.status >= 500
        ? 'El servicio no está disponible temporalmente. Intenta de nuevo en unos instantes.'
        : 'No se encontró el contenido solicitado.',
      response.status,
    );
  return response.json() as Promise<T>;
}
export const getRestaurant = (slug: string) =>
  get<Restaurant>('/public/restaurants/' + encodeURIComponent(slug));
/**
 * Directorio público. Una API anterior ignora `include_unpublished` y no manda
 * `published`, pero entonces solo devuelve restaurantes publicados: por eso el
 * valor ausente cuenta como publicado.
 */
export const getDirectory = async (
  filters: Record<string, string> = {},
  { includeUnpublished = false } = {},
) =>
  (
    await get<Restaurant[]>(
      '/public/restaurants?' +
        new URLSearchParams(
          includeUnpublished
            ? { ...filters, include_unpublished: 'true' }
            : filters,
        ),
    )
  ).map((r) => ({ ...r, published: r.published ?? true }));
export const getAvailability = (slug: string, query: string) =>
  get<AvailableTable[]>(
    '/public/restaurants/' +
      encodeURIComponent(slug) +
      '/availability?' +
      query,
  );
/** Aforo en vivo; null si la API aún no lo ofrece o falla, para no tumbar el perfil. */
export async function getLiveFloor(slug: string) {
  try {
    return await get<LiveFloor>(
      '/public/restaurants/' + encodeURIComponent(slug) + '/floor',
    );
  } catch {
    return null;
  }
}
export async function getPublishedPage(slug: string) {
  try {
    return await get<PublishedPage>(
      '/public/restaurants/' + encodeURIComponent(slug) + '/page',
    );
  } catch (error) {
    if (error instanceof PublicApiError && error.status === 404) return null;
    throw error;
  }
}
