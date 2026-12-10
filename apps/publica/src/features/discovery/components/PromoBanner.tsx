import Image from 'next/image';
import Link from 'next/link';
import type { Restaurant } from '@/types/domain';
import {
  BANNER_COLORS,
  restaurantLogo,
  restaurantPhoto,
} from '../utils/visuals';

export function PromoBanner({
  restaurant: r,
  index,
}: {
  restaurant: Restaurant;
  index: number;
}) {
  const photo = restaurantPhoto(r);
  const logo = photo ? null : restaurantLogo(r.name);
  const copy = (
    <div className="go-banner-copy">
      <h2>{'¡' + r.name + ' ya está aquí!'}</h2>
      <p>{r.description || 'Consulta su menú y reserva tu mesa.'}</p>
      <span className="go-banner-cta">Visitar</span>
    </div>
  );
  const art = photo ? (
    <div className="go-banner-photo" aria-hidden>
      <Image
        src={photo}
        alt=""
        fill
        sizes="(min-width: 768px) 240px, 120px"
        unoptimized
      />
    </div>
  ) : (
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
