import 'server-only';
import type { Restaurant } from '@/types/domain';
import {
  availabilityQuery,
  populateRestaurantWidgets,
  publishedWidgets,
} from '../../../../../gestion/src/features/page-builder/utils/restaurant-widget-preview';
import { getAvailability } from './public-api';

export async function resolvePublishedWidgets(
  html: string,
  restaurant: Restaurant,
) {
  const widgets = publishedWidgets(html);
  const queries = new Set<string>();
  const reserve = new Set<string>();
  for (const widget of widgets) {
    if (widget.type === 'restaurant-availability') {
      const query = availabilityQuery(widget.options);
      if (query && queries.size < 12) queries.add(query);
    }
    if (widget.type === 'restaurant-reservation' && reserve.size < 12) {
      reserve.add(widget.options.buttonText.trim() || 'Reservar mesa');
    }
  }
  const counts = new Map(
    await Promise.all(
      [...queries].map(async (query) => {
        try {
          const tables = await getAvailability(restaurant.slug, query);
          return [query, tables.length] as const;
        } catch {
          return [query, null] as const;
        }
      }),
    ),
  );
  return {
    html: populateRestaurantWidgets(html, restaurant, counts),
    reserve: [...reserve],
    hasWidgets: widgets.length > 0,
  };
}
