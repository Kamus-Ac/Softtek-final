import { notFound } from "next/navigation";
import { cache } from "react";
import { resolvePublishedPage } from "@/features/page-builder/services/published-page-service";
import { PublicRestaurantProfile } from "@/features/restaurants/components/PublicRestaurantProfile";
import { getPublicRestaurantMenu } from "@/features/restaurants/services/get-public-restaurant-menu";
import { getRestaurantMetadata } from "@/features/restaurants/utils/restaurant-metadata";
import { dataServices } from "@/lib/data-services";

const getRestaurant = cache((slug: string) => dataServices.restaurants.getBySlug(slug));

export async function generateMetadata({ params }: PageProps<"/restaurantes/[slug]">) {
  const slug = decodeURIComponent((await params).slug);
  const restaurant = await getRestaurant(slug);
  if (!restaurant) notFound();
  return getRestaurantMetadata(restaurant, slug, process.env.PUBLIC_SITE_ORIGIN);
}

export default async function RestaurantPage({ params }: PageProps<"/restaurantes/[slug]">) {
  const slug = decodeURIComponent((await params).slug);
  const restaurant = await getRestaurant(slug);
  if (!restaurant) notFound();

  const [publication, menu] = await Promise.all([
    resolvePublishedPage(dataServices.publishedPages, restaurant.id),
    getPublicRestaurantMenu(restaurant),
  ]);
  if (publication.status === "invalid") {
    console.warn("Publicación de restaurante inválida. Se muestra la ficha estándar.", {
      restaurantId: restaurant.id,
      path: publication.error.path,
    });
  }

  return <PublicRestaurantProfile restaurant={restaurant} menu={menu} publication={publication} />;
}
