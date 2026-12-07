import type { Metadata } from 'next';
import { RestaurantScreen } from '@/features/restaurants/components/RestaurantScreen';
import { getRestaurant } from '@/features/restaurants/services/public-api';
export const dynamic = 'force-dynamic';
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  try {
    const r = await getRestaurant((await params).slug);
    return {
      title: r.name + ' · ' + r.city,
      description: r.description,
      alternates: {
        canonical: new URL(
          '/' + encodeURIComponent(r.slug),
          process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:5175',
        ),
      },
    };
  } catch {
    return { title: 'Restaurante no disponible' };
  }
}
export default async function RestaurantPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return <RestaurantScreen slug={(await params).slug} />;
}
