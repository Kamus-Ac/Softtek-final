import Image from 'next/image';
import Link from 'next/link';
import { Heart, Star } from 'lucide-react';
import type { Restaurant } from '@/types/domain';
import { restaurantColor, restaurantLogo } from '../utils/visuals';

/** Calificación fija para la demo: la API aún no guarda reseñas. */
const DEMO_RATING = 5;

/** Tarjeta del directorio. Solo es enlace si el restaurante tiene página publicada. */
export function RestaurantCard({ restaurant: r }: { restaurant: Restaurant }) {
  const logo = restaurantLogo(r.name);
  const color = restaurantColor(r.slug);
  const details = [
    typeof r.occupancy === 'number' ? 'Aforo: ' + r.occupancy + '%' : r.city,
    r.cuisine,
  ]
    .filter(Boolean)
    .join(' • ');
  const body = (
    <>
      <div className="go-card-media" style={{ background: color }}>
        {logo ? (
          <Image src={logo} alt="" fill sizes="200px" />
        ) : (
          <span aria-hidden>{r.name.slice(0, 1)}</span>
        )}
      </div>
      <div className="go-card-info">
        <div className="go-card-title">
          <span className="go-dot" style={{ background: color }} aria-hidden />
          <h3>{r.name}</h3>
          <Heart size={14} aria-hidden className="go-heart" />
        </div>
        <p className="go-card-meta">{details}</p>
        <div className="go-card-rating">
          <span
            className="go-stars"
            role="img"
            aria-label={'Calificación ' + DEMO_RATING + ' de 5'}
          >
            {Array.from({ length: 5 }, (_, i) => (
              <Star
                key={i}
                aria-hidden
                className={i < DEMO_RATING ? 'is-on' : undefined}
              />
            ))}
          </span>
          <strong>{DEMO_RATING.toFixed(1)}</strong>
          <span className={'go-badge ' + (r.published ? 'is-new' : 'is-soon')}>
            {r.published ? 'Nuevo en Zomak' : 'Próximamente'}
          </span>
        </div>
      </div>
    </>
  );
  return r.published ? (
    <Link
      href={'/' + r.slug}
      className="go-card"
      aria-label={r.name + ' · Ver restaurante y reservar'}
    >
      {body}
    </Link>
  ) : (
    <article className="go-card is-disabled">{body}</article>
  );
}
