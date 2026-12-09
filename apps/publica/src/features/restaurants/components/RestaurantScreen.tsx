import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CalendarDays, CupSoda, Utensils } from 'lucide-react';
import {
  getLiveFloor,
  getRestaurant,
  getPublishedPage,
  PublicApiError,
} from '../services/public-api';
import {
  restaurantColor,
  restaurantLogo,
} from '@/features/discovery/utils/visuals';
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
  const [page, floor] = await Promise.all([
    getPublishedPage(slug),
    getLiveFloor(slug),
  ]);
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
  const color = restaurantColor(restaurant.slug);
  const logo = restaurantLogo(restaurant.name);
  return (
    <div className="go-profile">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: schema }}
      />
      {/* Lo único propio de cada restaurante es este banner: su página digital
          publicada desde Gestión. Todo lo demás es la misma plantilla. */}
      <header className="go-profile-banner" style={{ background: color }}>
        {page && widgets ? (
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
        ) : (
          <div className="go-profile-cover">
            {logo ? (
              <Image
                src={logo}
                alt=""
                fill
                sizes="(max-width: 900px) 100vw, 600px"
                priority
              />
            ) : (
              <span aria-hidden>{restaurant.name}</span>
            )}
          </div>
        )}
        <ProfileWave />
      </header>
      <section className="go-profile-info">
        <Link className="go-back" href="/" aria-label="Volver al directorio">
          <ArrowLeft size={18} aria-hidden />
        </Link>
        <div>
          <h1>{restaurant.name}</h1>
          <p>
            {[restaurant.cuisine, restaurant.city].filter(Boolean).join(' · ')}{' '}
            · {restaurant.openingTime} a {restaurant.closingTime}
          </p>
          {restaurant.address ? <p>{restaurant.address}</p> : null}
        </div>
        {widgets?.reserve.map((text) => (
          <a className="go-chip-link" href="#reservar" key={text}>
            <CalendarDays size={14} aria-hidden /> {text}
          </a>
        ))}
      </section>
      {!page ? (
        <p className="go-profile-note">
          {restaurant.name} aún está preparando su página digital; ya puedes ver
          su menú y reservar.
        </p>
      ) : null}
      <div className="go-profile-body">
        <ReservationForm slug={slug} initialFloor={floor} />
        <section className="go-profile-section go-dishes">
          <h2>Menú</h2>
          {restaurant.menu.length ? (
            restaurant.menu.map((p) => (
              <article className="menu-item" key={p.id}>
                <div>
                  <strong>{p.name}</strong>
                  <small>{p.description || p.category}</small>
                  <span className="go-price">{money(p.priceCents)}</span>
                </div>
                <span className="go-dish-art" style={{ color }} aria-hidden>
                  {/bebida|drink/i.test(p.category) ? (
                    <CupSoda size={34} />
                  ) : (
                    <Utensils size={34} />
                  )}
                </span>
              </article>
            ))
          ) : (
            <p>El menú estará disponible próximamente.</p>
          )}
        </section>
      </div>
    </div>
  );
}

/** Ola del diseño de Figma que separa el banner de la plantilla común. */
function ProfileWave() {
  return (
    <svg
      className="go-profile-wave"
      viewBox="0 0 402 44"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d="M0 6C120-6 270-4 402 12V44H0Z" fill="#e8202a" />
      <path d="M0 15C130 3 275 5 402 21V44H0Z" fill="#5f19eb" />
      <path d="M0 44V36C140 37 290 32 402 25V44Z" fill="#fff" />
    </svg>
  );
}
