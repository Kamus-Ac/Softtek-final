import Image from "next/image";
import Link from "next/link";
import { routes } from "@/config/routes";
import type { RestaurantSummary } from "../types/restaurant";

const placeholder = { url: "/images/restaurant-placeholder.svg", alt: "" };
const localImagePath = /^\/images\/(?:[\w-]+\/)*[\w-]+\.(?:avif|gif|jpe?g|png|svg|webp)$/i;

export function RestaurantCard({ restaurant }: { restaurant: RestaurantSummary }) {
  const { name, slug, description, location, cuisines, coverImage } = restaurant;
  const image = coverImage && localImagePath.test(coverImage.url) ? coverImage : placeholder;
  const place = [location.city, location.state].map((part) => part.trim()).filter(Boolean).join(", ");

  return (
    <article className="h-full">
      <Link href={routes.restaurant(slug)} aria-label={name}
        className="group flex h-full flex-col overflow-hidden rounded-xl border border-stone-300 bg-white no-underline hover:border-stone-500 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800">
        <div className="relative aspect-[16/9] bg-stone-100">
          <Image src={image.url} alt={image.alt} fill className="object-cover"
            sizes="(min-width: 1024px) 310px, (min-width: 640px) 50vw, 100vw" />
        </div>
        <div className="space-y-2 p-4">
          <h3 className="wrap-break-word text-lg font-semibold text-stone-950 group-hover:underline">{name}</h3>
          {place && <p className="wrap-break-word text-sm text-stone-700">{place}</p>}
          {cuisines.length > 0 && <p className="wrap-break-word text-sm font-medium text-emerald-900">{cuisines.join(" · ")}</p>}
          {description && <p className="wrap-break-word text-sm leading-6 text-stone-700">{description}</p>}
        </div>
      </Link>
    </article>
  );
}
