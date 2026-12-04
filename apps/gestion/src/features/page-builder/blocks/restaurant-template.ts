import type { Editor } from 'grapesjs';
import type { RestaurantPageContext } from '../types/restaurant-widgets';
import { escapeWidgetText } from '../utils/restaurant-widget-preview';

const styles = `
  .zomak-restaurant-template { max-width: 72rem; margin-inline: auto; background: #fbf8f2; color: #252520; font-family: system-ui, sans-serif; }
  .zomak-restaurant-cover { padding: clamp(2rem, 10vw, 7rem) clamp(1rem, 5vw, 4rem); background: #252520; color: #fff9ee; }
  .zomak-restaurant-cover h1 { margin: 0; font-size: clamp(2rem, 6vw, 4.25rem); line-height: 1.1; }
  .zomak-restaurant-template .builder-restaurant-widget { border-bottom: 1px solid #ddd7ca; }
`;

export function insertRestaurantTemplate(
  editor: Editor,
  restaurant: RestaurantPageContext | null,
) {
  const name = escapeWidgetText(restaurant?.name || 'Tu restaurante');
  const description = escapeWidgetText(restaurant?.description || '');
  const [template] = editor.addComponents({
    tagName: 'section',
    name: 'Plantilla de restaurante',
    classes: ['zomak-restaurant-template'],
    styles,
    components: [
      {
        tagName: 'header',
        classes: ['zomak-restaurant-cover'],
        components: `<h1>${name}</h1>${description ? `<p>${description}</p>` : ''}`,
      },
      { type: 'restaurant-menu', menuLayout: 'grid' },
      { type: 'restaurant-hours' },
      { type: 'restaurant-reservation' },
    ],
  });
  editor.select(template);
}
