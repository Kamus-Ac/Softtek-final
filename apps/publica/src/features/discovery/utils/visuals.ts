import type { StaticImageData } from 'next/image';
import type { Restaurant } from '@/types/domain';
import regiomontacos from '@/assets/images/landing-page/collaborators/regiomontacosdonchepo.webp';
import chilo from '@/assets/images/landing-page/collaborators/chilo.webp';
import shakeshack from '@/assets/images/landing-page/collaborators/shakeshack.webp';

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
];

/**
 * Portadas fijas para restaurantes de la demo que aún no suben foto desde
 * Gestión. Fotos de Unsplash (licencia libre, sin marcas) servidas por su CDN.
 * La foto subida en Gestión siempre tiene prioridad.
 */
const unsplash = (id: string) =>
  'https://images.unsplash.com/' +
  id +
  '?w=1200&h=675&fit=crop&q=70&auto=format';
const DEMO_PHOTOS: [RegExp, string][] = [
  // Tacos de res con cebolla y cilantro: unsplash.com/photos/z_PfaGzeN9E
  [/tacos\s*pipe/i, unsplash('photo-1599974579688-8dbdd335c77f')],
  // Pollo asado a la parrilla: unsplash.com/photos/e_A-SFvqV08
  [/pollo\s*loco/i, unsplash('photo-1630564510761-a560db92a09b')],
];

/** Colores del diseño de Zomak-Go para banners y marcas de tarjeta. */
export const BANNER_COLORS = ['#f72b83', '#97de15', '#2bcaf7'];
const DOT_COLORS = ['#f72b83', '#0878e0', '#e00870', '#7b08e0', '#97de15'];

export const restaurantLogo = (name: string) =>
  LOGOS.find(([pattern]) => pattern.test(name))?.[1] ?? null;

/**
 * Foto subida desde Gestión (https://… o una ruta de la web pública) o, si no
 * hay, la portada fija de la demo para ese nombre.
 */
export function restaurantPhoto(r: Pick<Restaurant, 'imageUrl' | 'name'>) {
  const url = r.imageUrl?.trim() ?? '';
  if (/^(https:\/\/|\/[^/])/.test(url)) return url;
  return (
    DEMO_PHOTOS.find(([pattern]) => pattern.test(r.name ?? ''))?.[1] ?? null
  );
}

export function restaurantColor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return DOT_COLORS[hash % DOT_COLORS.length];
}
