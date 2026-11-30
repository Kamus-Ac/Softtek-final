import type { MetadataRoute } from 'next';
import { getDirectory } from '@/features/restaurants/services/public-api';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:5175';
  return [
    { url: origin + '/' },
    ...(await getDirectory()).map((r) => ({ url: origin + '/' + r.slug })),
  ];
}
