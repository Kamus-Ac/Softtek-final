import type { StaticImageData } from 'next/image';
import type { Restaurant } from '@/types/domain';
import regiomontacos from '@/assets/images/landing-page/collaborators/regiomontacosdonchepo.webp';
import chilo from '@/assets/images/landing-page/collaborators/chilo.webp';
import shakeshack from '@/assets/images/landing-page/collaborators/shakeshack.webp';
import tacosPipe from '@/assets/images/landing-page/collaborators/tacos-pipe.webp';
import polloLoco from '@/assets/images/landing-page/collaborators/pollo-loco.webp';

/**
 * Imagen de cada restaurante en Zomak-Go. Primero su foto de portada
 * (`imageUrl`, se pone en Gestión › Configuración › Restaurante). Sin foto,
 * reutilizamos los logos de la landing cuando el nombre coincide y, si no, una
 * tarjeta de color con la inicial. Ver docs/publica.md › «Imágenes».
 */
const LOGOS: [RegExp, StaticImageData][] = [
  [/regiomon\s*tacos/i, regiomontacos],
  [/chilo/i, chilo],
  [/shake\s*shack/i, shakeshack],
  [/tacos\s*pipe/i, tacosPipe],
  [/pollo\s*loco/i, polloLoco],
];

/** Colores del diseño de Zomak-Go para banners y marcas de tarjeta. */
export const BANNER_COLORS = ['#f72b83', '#97de15', '#2bcaf7'];
const DOT_COLORS = ['#f72b83', '#0878e0', '#e00870', '#7b08e0', '#97de15'];

export const restaurantLogo = (name: string) =>
  LOGOS.find(([pattern]) => pattern.test(name))?.[1] ?? null;

/** Foto subida desde Gestión: https://… o una ruta de la web pública. */
export function restaurantPhoto(r: Pick<Restaurant, 'imageUrl'>) {
  const url = r.imageUrl?.trim() ?? '';
  return /^(https:\/\/|\/[^/])/.test(url) ? url : null;
}

export function restaurantColor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return DOT_COLORS[hash % DOT_COLORS.length];
}
