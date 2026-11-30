import type { Metadata } from "next";
import { routes } from "@/config/routes";
import type { RestaurantDetail } from "../types/restaurant";
import { isPublicRestaurantImage } from "./restaurant-display";

export function getRestaurantMetadata(
  restaurant: RestaurantDetail, requestedSlug: string, configuredOrigin?: string,
): Metadata {
  const { name, slug, location, coverImage } = restaurant;
  const city = [location.city, location.state, location.country].filter(Boolean).join(", ");
  const description = restaurant.description?.trim()
    || (city ? `Consulta la ficha de ${name} en ${city}.` : `Consulta la ficha de ${name}.`);
  const canonical = routes.restaurant(slug);
  const origin = configuredOrigin && URL.canParse(configuredOrigin) ? new URL(configuredOrigin) : null;
  const hasPublicOrigin = origin && ["https:", "http:"].includes(origin.protocol)
    && !origin.username && !origin.password && origin.pathname === "/" && !origin.search && !origin.hash;
  const publicUrl = hasPublicOrigin ? new URL(canonical, origin) : null;
  const image = publicUrl && coverImage && isPublicRestaurantImage(coverImage.url)
    ? { url: new URL(coverImage.url, publicUrl), alt: coverImage.alt }
    : null;

  return {
    title: `${name} | Plataforma de restaurantes`,
    description,
    ...(slug !== requestedSlug && { robots: { index: false, follow: true } }),
    ...(publicUrl && { alternates: { canonical: publicUrl } }),
    openGraph: {
      type: "website",
      title: name,
      description,
      ...(publicUrl && { url: publicUrl }),
      ...(image && { images: [image] }),
    },
  };
}
