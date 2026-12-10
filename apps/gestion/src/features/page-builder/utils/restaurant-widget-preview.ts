import { allowKeys, readRecord } from '../schemas/page-values';
import { readRestaurantWidgetOptions } from '../schemas/restaurant-widgets';
import {
  isRestaurantWidgetType,
  type RestaurantPageContext,
  type RestaurantWidgetBlock,
} from '../types/restaurant-widgets';

// Versioned class token carrying only type and validated presentation options.
// Classes survive the existing HTML sanitizer. Restaurant data is resolved per page.
export const widgetMarkerPrefix = 'zomak-widget-v1-';
const maxMarkerLength = 50_000;
const sectionOrTag =
  /<!--[\s\S]*?-->|<section\b((?:[^<>"']|"[^"]*"|'[^']*')*)>\s*<\/section>|<\/?[a-z](?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
const attributes = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g;
const localTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function escapeWidgetText(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function widgetMarker(block: RestaurantWidgetBlock) {
  return (
    widgetMarkerPrefix +
    encodeURIComponent(
      JSON.stringify({
        type: block.type,
        options: block.options,
      }),
    )
  );
}

function readMarker(token: string) {
  if (!token.startsWith(widgetMarkerPrefix) || token.length > maxMarkerLength)
    return null;
  try {
    const input = readRecord(
      JSON.parse(decodeURIComponent(token.slice(widgetMarkerPrefix.length))),
      'widget',
    );
    allowKeys(input, ['type', 'options'], 'widget');
    if (!isRestaurantWidgetType(input.type)) return null;
    const options = readRestaurantWidgetOptions(
      input.type,
      input.options,
      'widget.options',
    );
    return { type: input.type, options } as RestaurantWidgetBlock;
  } catch {
    return null;
  }
}

function widgetInSection(attrs: string | undefined) {
  if (attrs === undefined) return null;
  for (const [, name, double, single, bare] of attrs.matchAll(attributes)) {
    if (name.toLowerCase() !== 'class') continue;
    const tokens = (double ?? single ?? bare ?? '').split(/\s+/);
    const marker = tokens.find((token) => token.startsWith(widgetMarkerPrefix));
    return marker ? readMarker(marker) : null;
  }
  return null;
}

export function publishedWidgets(html: string) {
  const widgets: RestaurantWidgetBlock[] = [];
  for (const [, attrs] of html.matchAll(sectionOrTag)) {
    const widget = widgetInSection(attrs);
    if (widget) widgets.push(widget);
  }
  return widgets;
}

export function availabilityQuery(
  options: Extract<
    RestaurantWidgetBlock,
    { type: 'restaurant-availability' }
  >['options'],
) {
  const { date, time, guests } = options;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !localTime.test(time) ||
    !/^(?:[1-9]|[12]\d|30)$/.test(guests)
  )
    return null;
  const day = new Date(date + 'T00:00:00Z');
  if (
    !Number.isFinite(day.valueOf()) ||
    day.toISOString().slice(0, 10) !== date
  )
    return null;
  return new URLSearchParams({ date, time, guests }).toString();
}

const price = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});
const text = escapeWidgetText;
// Foto de platillo: https://… o ruta absoluta (sin comillas ni espacios, así
// cabe segura en un atributo). Cualquier otra cosa se ignora.
const dishPhoto = /^(?:https:\/\/|\/(?!\/))[^\s"'<>`\\]+$/;

export function menuPhotoSrc(url: string | undefined) {
  const value = url?.trim() ?? '';
  return dishPhoto.test(value) ? value : null;
}

function menuItemHtml(
  item: NonNullable<RestaurantPageContext['menu']>[number],
  showDescriptions: boolean,
  photoOrigin = '',
) {
  let photo = menuPhotoSrc(item.imageUrl);
  if (photo?.startsWith('/') && /^https?:\/\/[^/\s"'<>`\\]+$/.test(photoOrigin))
    photo = photoOrigin + photo;
  return `<li${photo ? ' class="zomak-widget-dish"' : ''}>${photo ? `<img src="${text(photo)}" alt="" loading="lazy" decoding="async">` : ''}<strong>${text(item.name)}</strong>${showDescriptions && item.description ? `<p>${text(item.description)}</p>` : ''}<span>${text(price.format(item.priceCents / 100))}</span></li>`;
}

export function restaurantWidgetHtml(
  block: RestaurantWidgetBlock,
  context: RestaurantPageContext | null,
  count?: number | null,
) {
  if (block.type === 'restaurant-menu') {
    const { menuTitle, menuLayout, showDescriptions } = block.options;
    const categories = new Map<
      string,
      NonNullable<RestaurantPageContext['menu']>[number][]
    >();
    for (const item of context?.menu ?? []) {
      const category = item.category || 'Especialidades';
      const items = categories.get(category) ?? [];
      items.push(item);
      categories.set(category, items);
    }
    return `<div class="zomak-widget-content ${menuLayout === 'grid' ? 'zomak-widget-grid' : ''}">
      <h2>${text(menuTitle.trim() || 'Menú')}</h2>${
        categories.size
          ? [...categories]
              .map(
                ([name, items]) =>
                  `<section><h3>${text(name)}</h3><ul>${items
                    .map((item) =>
                      menuItemHtml(
                        item,
                        showDescriptions,
                        context?.photoOrigin,
                      ),
                    )
                    .join('')}</ul></section>`,
              )
              .join('')
          : '<p>El menú aún no está disponible.</p>'
      }</div>`;
  }

  const { options } = block;
  let content: string;
  switch (block.type) {
    case 'restaurant-hours':
      content =
        context &&
        localTime.test(context.openingTime) &&
        localTime.test(context.closingTime)
          ? `Horario publicado: ${context.openingTime} a ${context.closingTime}.`
          : 'Sin horarios comerciales publicados.';
      break;
    case 'restaurant-location':
      content =
        [context?.address, block.options.showCity ? context?.city : '']
          .filter(Boolean)
          .join(' · ') || 'Sin ubicación pública.';
      break;
    case 'restaurant-contact':
      content = 'Sin canales de contacto publicados.';
      break;
    case 'restaurant-availability': {
      const query = availabilityQuery(block.options);
      content = query
        ? `${block.options.date} · ${block.options.time} · ${block.options.guests} personas. ${count === undefined ? 'La consulta se realiza al abrir la página pública.' : count === null ? 'No se pudo consultar disponibilidad.' : count === 0 ? 'Sin mesas disponibles.' : `${count} ${count === 1 ? 'mesa disponible' : 'mesas disponibles'}.`}`
        : 'Selecciona fecha, hora y número de personas en el formulario de reserva para consultar disponibilidad.';
      break;
    }
    case 'restaurant-reservation':
      content = block.options.description;
      break;
  }
  const presentation =
    'alignment' in options ? options.alignment : options.layout;
  const displayClass = ['center', 'right', 'compact'].includes(presentation)
    ? 'zomak-widget-' + presentation
    : '';
  const action =
    block.type === 'restaurant-reservation'
      ? `<p class="zomak-widget-note">${text(block.options.buttonText || 'Reservar mesa')} · Usa el formulario de reserva debajo de la página.</p>`
      : '';
  return `<div class="zomak-widget-content ${displayClass}"><h2>${text(options.heading)}</h2><p>${text(content)}</p>${action}</div>`;
}

export function populateRestaurantWidgets(
  html: string,
  context: RestaurantPageContext | null,
  counts?: ReadonlyMap<string, number | null>,
) {
  return html.replace(sectionOrTag, (section: string, attrs?: string) => {
    const widget = widgetInSection(attrs);
    if (!widget) return section;
    const query =
      widget.type === 'restaurant-availability'
        ? availabilityQuery(widget.options)
        : null;
    const count = query && counts ? (counts.get(query) ?? null) : undefined;
    return `<section${attrs}>${restaurantWidgetHtml(widget, context, count)}</section>`;
  });
}

export const restaurantWidgetCss = `
  :where(.builder-restaurant-widget) { box-sizing: border-box; padding: clamp(1rem, 4vw, 2.75rem); }
  :where(.zomak-widget-content) { overflow-wrap: anywhere; }
  :where(.zomak-widget-content h2) { margin: 0 0 0.65em; font-size: 1.65em; }
  :where(.zomak-widget-content ul) { display: grid; gap: .75rem; padding: 0; list-style: none; }
  :where(.zomak-widget-content li) { padding: .75rem 0; border-bottom: 1px solid #9996; }
  :where(.zomak-widget-content li p) { margin: .25rem 0; }
  :where(.zomak-widget-content li span) { display: block; margin-top: .4em; }
  :where(.zomak-widget-grid ul) { grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); }
  :where(.zomak-widget-content li.zomak-widget-dish) { display: grid; grid-template-columns: 5.5rem 1fr; column-gap: 1rem; align-content: start; }
  :where(.zomak-widget-dish img) { grid-row: 1 / span 3; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: .6rem; background: #9993; }
  :where(.zomak-widget-dish > :not(img)) { grid-column: 2; }
  :where(.zomak-widget-grid li.zomak-widget-dish) { grid-template-columns: 1fr; }
  :where(.zomak-widget-grid .zomak-widget-dish img) { grid-row: auto; aspect-ratio: 4 / 3; margin-bottom: .5rem; }
  :where(.zomak-widget-grid .zomak-widget-dish > :not(img)) { grid-column: 1; }
  :where(.zomak-widget-center) { text-align: center; }
  :where(.zomak-widget-right) { text-align: right; }
  :where(.zomak-widget-compact p) { margin-block: .25em; }
  :where(.zomak-widget-note) { font-weight: 600; }
`;
