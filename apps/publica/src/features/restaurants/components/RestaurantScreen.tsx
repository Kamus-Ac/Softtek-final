import Image from "next/image";
import Link from "next/link";
import { routes } from "@/config/routes";
import type { Menu } from "../types/menu";
import type { RestaurantImage } from "../types/restaurant-image";
import type { RestaurantDetail } from "../types/restaurant";
import { formatOpeningHours, isPublicRestaurantImage } from "../utils/restaurant-display";
import { RestaurantMenu } from "./RestaurantMenu";

function RestaurantPhoto({ image, sizes }: { image: RestaurantImage; sizes: string }) {
  return (
    <div className="relative aspect-video overflow-hidden rounded-lg bg-neutral-100">
      <Image src={image.url} alt={image.alt} fill sizes={sizes} className="object-cover" />
    </div>
  );
}

export function RestaurantScreen({ restaurant, menu }: { restaurant: RestaurantDetail; menu: Menu | null }) {
  const { name, description, cuisines, coverImage, gallery, location, contact, openingHours, slug } = restaurant;
  const publicGallery = gallery.filter(({ url }) => isPublicRestaurantImage(url));
  const locality = [location.city, location.state, location.country].filter(Boolean).join(", ");
  const hours = formatOpeningHours(openingHours ?? null, true);
  const contactRows = [
    { label: "Teléfono", value: contact?.phone },
    { label: "Correo electrónico", value: contact?.email },
    { label: "Sitio web", value: contact?.websiteUrl },
  ].filter(({ value }) => value?.trim());

  return (
    <article className="mx-auto max-w-5xl space-y-10 px-4 py-8 text-neutral-900 sm:px-6 sm:py-12">
      <header className="grid items-center gap-6 md:grid-cols-2">
        <div className="space-y-3">
          {cuisines.length > 0 && <p className="font-medium">{cuisines.join(" · ")}</p>}
          <h1 className="text-3xl sm:text-4xl">{name}</h1>
          {description && <p className="text-neutral-700">{description}</p>}
          {locality && <p>{locality}</p>}
          <Link href={routes.reserve(slug)}
            className="inline-flex rounded-md bg-neutral-900 px-4 py-2 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neutral-900">
            Ir al proceso de reserva
          </Link>
          <p className="text-sm text-neutral-700">Restaurante y flujo de reserva de demostración.</p>
        </div>
        {coverImage && isPublicRestaurantImage(coverImage.url)
          && <RestaurantPhoto image={coverImage} sizes="(min-width: 1024px) 480px, (min-width: 768px) 50vw, 100vw" />}
      </header>

      {publicGallery.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-2xl font-semibold">Galería</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {publicGallery.map((image, index) => (
              <li key={`${image.url}-${index}`}>
                <RestaurantPhoto image={image} sizes="(min-width: 1024px) 320px, (min-width: 640px) 50vw, 100vw" />
              </li>
            ))}
          </ul>
        </section>
      )}

      <RestaurantMenu menu={menu} />

      <div className="grid gap-8 md:grid-cols-2">
        <section className="space-y-3">
          <h2 className="text-2xl font-semibold">Horarios comerciales</h2>
          {hours.length > 0 ? (
            <dl className="divide-y divide-neutral-200">
              {hours.map(({ label, value }) => (
                <div key={label} className="grid gap-1 py-2 sm:grid-cols-[7rem_1fr]">
                  <dt className="font-medium">{label}</dt><dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : <p>Sin horarios comerciales publicados.</p>}
        </section>
        <div className="min-w-0 space-y-6">
          {(location.address || locality) && (
            <section className="space-y-3">
              <h2 className="text-2xl font-semibold">Ubicación</h2>
              <address className="not-italic">
                {location.address && <p>{location.address}</p>}
                {locality && <p>{locality}</p>}
              </address>
            </section>
          )}
          {contactRows.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-2xl font-semibold">Contacto</h2>
              <dl className="space-y-2">
                {contactRows.map(({ label, value }) => (
                  <div key={label}><dt className="font-medium">{label}</dt><dd className="wrap-anywhere">{value}</dd></div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>
    </article>
  );
}
