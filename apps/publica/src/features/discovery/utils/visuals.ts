import type { StaticImageData } from 'next/image';
import regiomontacos from '@/assets/images/landing-page/collaborators/regiomontacosdonchepo.webp';
import chilo from '@/assets/images/landing-page/collaborators/chilo.webp';
import shakeshack from '@/assets/images/landing-page/collaborators/shakeshack.webp';

/**
 * La API aún no guarda imagen por restaurante: reutilizamos los logos que ya
 * existen en la landing cuando el nombre coincide y, si no, una tarjeta de color
 * con la inicial. Es solo presentación; los datos vienen siempre de la API.
 */
const LOGOS: [RegExp, StaticImageData][] = [
  [/regiomon\s*tacos/i, regiomontacos],
  [/chilo/i, chilo],
  [/shake\s*shack/i, shakeshack],
];

/** Colores del diseño de Zomak-Go para banners y marcas de tarjeta. */
export const BANNER_COLORS = ['#f72b83', '#97de15', '#2bcaf7'];
const DOT_COLORS = ['#f72b83', '#0878e0', '#e00870', '#7b08e0', '#97de15'];

export const restaurantLogo = (name: string) =>
  LOGOS.find(([pattern]) => pattern.test(name))?.[1] ?? null;

export function restaurantColor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return DOT_COLORS[hash % DOT_COLORS.length];
}
