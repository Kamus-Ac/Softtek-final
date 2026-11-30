import { notFound } from "next/navigation";
import { cache } from "react";
import { RestaurantNavigation } from "@/components/layout/RestaurantNavigation";
import { ReserveScreen } from "@/features/reservations/components/ReserveScreen";
import { dataServices } from "@/lib/data-services";

const getRequestTime = cache(() => Date.now());

export default async function ReservePage({ params, searchParams }: PageProps<"/restaurantes/[slug]/reservar">) {
  const { slug: segment } = await params;
  const slug = decodeURIComponent(segment);
  const restaurant = await dataServices.restaurants.getBySlug(slug);
  if (!restaurant) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <RestaurantNavigation slug={restaurant.slug} />
      <ReserveScreen restaurant={restaurant} params={await searchParams} now={getRequestTime()} />
    </div>
  );
}
