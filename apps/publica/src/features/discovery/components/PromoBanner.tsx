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
      <h2>{'¡' + r.name + ' ya está aquí!'}</h2>
      <p>{r.description || 'Consulta su menú y reserva tu mesa.'}</p>
      <span className="go-banner-cta">Visitar</span>
    </div>
  );
  const art = (
    <div className="go-banner-art" aria-hidden>
      {logo ? <Image src={logo} alt="" fill sizes="200px" /> : null}
    </div>
  );
  const style = { background: BANNER_COLORS[index % BANNER_COLORS.length] };
  return (
    <Link
      href={'/' + r.slug}
      className="go-banner"
      style={style}
      aria-label={'Visitar ' + r.name}
    >
      {copy}
      {art}
    </Link>
  );
}
