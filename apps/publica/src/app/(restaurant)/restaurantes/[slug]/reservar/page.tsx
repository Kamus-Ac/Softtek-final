import { notFound } from "next/navigation";
import { cache } from "react";
import { RestaurantNavigation } from "@/components/layout/RestaurantNavigation";
import { getReservationContactFromSession } from "@/features/account/services/customer-profile";
import { getCurrentCustomerSession } from "@/features/auth/services/request-auth";
import { ReserveScreen } from "@/features/reservations/components/ReserveScreen";
import { dataServices } from "@/lib/data-services";

const getRequestTime = cache(() => Date.now());

export default async function ReservePage({ params, searchParams }: PageProps<"/restaurantes/[slug]/reservar">) {
  const { slug: segment } = await params;
  const slug = decodeURIComponent(segment);
  const restaurant = await dataServices.restaurants.getBySlug(slug);
  if (!restaurant) notFound();
  const prefill = getReservationContactFromSession(await getCurrentCustomerSession());

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <RestaurantNavigation slug={restaurant.slug} />
      <ReserveScreen restaurant={restaurant} params={await searchParams} now={getRequestTime()} prefill={prefill} />
    </div>
  );
}
