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
  restaurantPhoto,
} from '@/features/discovery/utils/visuals';
import { ReservationForm } from '@/features/reservations/components/ReservationForm';
import { money } from '@/lib/format';
import { resolvePublishedWidgets } from '../services/published-widgets';
import { PublishedPage } from './PublishedPage';
import {
  menuPhotoSrc,
  restaurantWidgetCss,
} from '../../../../../gestion/src/features/page-builder/utils/restaurant-widget-preview';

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
  const photo = restaurantPhoto(restaurant);
  const logo = photo ? null : restaurantLogo(restaurant.name);
  return (
    <div className="go-profile">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: schema }}
      />
      {/* Esta sección es del restaurante: su página digital publicada desde
          Gestión, completa y con su propio diseño. Sin página, una portada
          sencilla con su foto (o color y logo). */}
      {page && widgets ? (
        <header className="go-profile-page">
          <PublishedPage
            html={
              '<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
              (widgets.hasWidgets ? restaurantWidgetCss : '') +
              page.css +
              '</style></head><body>' +
              widgets.html +
              '</body></html>'
            }
          />
        </header>
      ) : (
        <header className="go-profile-banner" style={{ background: color }}>
          <div className="go-profile-cover">
            {photo ? (
              <Image
                className="is-photo"
                src={photo}
                alt=""
                fill
                sizes="(max-width: 900px) 100vw, 1100px"
                priority
                unoptimized
              />
            ) : logo ? (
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
        </header>
      )}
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
            restaurant.menu.map((p) => {
              // Foto del platillo (Gestión › Menú); sin foto, el ícono de siempre.
              const photo = menuPhotoSrc(p.imageUrl);
              return (
                <article className="menu-item" key={p.id}>
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.description || p.category}</small>
                    <span className="go-price">{money(p.priceCents)}</span>
                  </div>
                  <span
                    className={'go-dish-art' + (photo ? ' is-photo' : '')}
                    style={{ color }}
                    aria-hidden
                  >
                    {photo ? (
                      <Image src={photo} alt="" fill sizes="88px" unoptimized />
                    ) : /bebida|drink/i.test(p.category) ? (
                      <CupSoda size={34} />
                    ) : (
                      <Utensils size={34} />
                    )}
                  </span>
                </article>
              );
            })
          ) : (
            <p>El menú estará disponible próximamente.</p>
          )}
        </section>
      </div>
    </div>
  );
}
