import Image from 'next/image';
import Link from 'next/link';
import type { Restaurant } from '@/types/domain';
import { BANNER_COLORS, restaurantLogo } from '../utils/visuals';

export function PromoBanner({
  restaurant: r,
  index,
}: {
  restaurant: Restaurant;
  index: number;
}) {
  const logo = restaurantLogo(r.name);
  const copy = (
    <div className="go-banner-copy">
      <h2>
        {r.published
          ? '¡' + r.name + ' ya está aquí!'
          : r.name + ' llega pronto a Zomak'}
      </h2>
      <p>
        {r.description ||
          (r.published
            ? 'Consulta su menú y reserva tu mesa.'
            : 'Muy pronto podrás ver su menú y reservar.')}
      </p>
      <span className="go-banner-cta">
        {r.published ? 'Visitar' : 'Próximamente'}
      </span>
    </div>
  );
  const art = (
    <div className="go-banner-art" aria-hidden>
      {logo ? <Image src={logo} alt="" fill sizes="200px" /> : null}
    </div>
  );
  const style = { background: BANNER_COLORS[index % BANNER_COLORS.length] };
  return r.published ? (
    <Link
      href={'/' + r.slug}
      className="go-banner"
      style={style}
      aria-label={'Visitar ' + r.name}
    >
      {copy}
      {art}
    </Link>
  ) : (
    <article className="go-banner is-disabled" style={style}>
      {copy}
      {art}
    </article>
  );
}
