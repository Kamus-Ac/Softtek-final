import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CalendarDays, Utensils } from 'lucide-react';
import {
  getRestaurant,
  getPublishedPage,
  PublicApiError,
} from '../services/public-api';
import { ReservationForm } from '@/features/reservations/components/ReservationForm';
import { money } from '@/lib/format';
import { resolvePublishedWidgets } from '../services/published-widgets';
import { restaurantWidgetCss } from '../../../../../gestion/src/features/page-builder/utils/restaurant-widget-preview';

export async function RestaurantScreen({ slug }: { slug: string }) {
  let restaurant;
  try {
    restaurant = await getRestaurant(slug);
  } catch (error) {
    if (error instanceof PublicApiError && error.status === 404) notFound();
    throw error;
  }
  const page = await getPublishedPage(slug);
  const widgets = page
    ? await resolvePublishedWidgets(page.html, restaurant)
    : null;
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: restaurant.name,
    address: restaurant.address,
    servesCuisine: restaurant.cuisine,
  }).replace(/</g, '\\u003c');
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: schema }}
      />
      <Link className="restaurant-action" href="/">
        <ArrowLeft size={16} aria-hidden /> Volver al directorio
      </Link>
      <section className="restaurant-heading">
        <div>
          <span className="eyebrow">
            {restaurant.cuisine} · {restaurant.city}
          </span>
          <h1>{restaurant.name}</h1>
          <p>{restaurant.description}</p>
          <p>
            {restaurant.address} · {restaurant.openingTime} a{' '}
            {restaurant.closingTime}
          </p>
        </div>
        <a className="primary restaurant-action" href="#reservar">
          <CalendarDays size={16} aria-hidden /> Reservar una mesa
        </a>
      </section>
      {page && widgets ? (
        <>
          <iframe
            sandbox=""
            referrerPolicy="no-referrer"
            id="digital-page"
            className="digital-page"
            title="Página digital del restaurante"
            srcDoc={
              '<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
              (widgets.hasWidgets ? restaurantWidgetCss : '') +
              page.css +
              '</style></head><body>' +
              widgets.html +
              '</body></html>'
            }
          />
          {widgets.reserve.length > 0 && (
            <p>
              {widgets.reserve.map((text) => (
                <a
                  className="primary restaurant-action"
                  href="#reservar"
                  key={text}
                >
                  <CalendarDays size={16} aria-hidden /> {text}
                </a>
              ))}
            </p>
          )}
        </>
      ) : (
        <p className="notice">
          El restaurante aún está preparando su página digital.
        </p>
      )}
      <div className="public-split">
        <section className="card">
          <h2 className="restaurant-action">
            <Utensils size={20} aria-hidden /> Menú
          </h2>
          {restaurant.menu.length ? (
            restaurant.menu.map((p) => (
              <article className="menu-item" key={p.id}>
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {p.category} · {p.description}
                  </small>
                </div>
                <span>{money(p.priceCents)}</span>
              </article>
            ))
          ) : (
            <p>El menú estará disponible próximamente.</p>
          )}
        </section>
        <ReservationForm slug={slug} />
      </div>
    </>
  );
}
