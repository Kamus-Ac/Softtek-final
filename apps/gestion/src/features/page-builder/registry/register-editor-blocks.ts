import type { Editor } from 'grapesjs';
import {
  registerLayoutComponents,
  restaurantBlocks,
} from '../blocks/restaurant-blocks';
import { editorIconMarkup, type IconName } from '../editor/components/icons';
import { registerRestaurantWidgets } from '../blocks/restaurant-widgets';
import type { RestaurantPageContext } from '../types/restaurant-widgets';

const blockIcons: Record<string, IconName> = {
  hero: 'cover',
  text: 'text',
  menu: 'layers',
  contact: 'contact',
  heading: 'heading',
  paragraph: 'text',
  image: 'image',
  button: 'button',
  section: 'section',
  container: 'container',
  'columns-2': 'columns',
  'columns-3': 'columnsThree',
  divider: 'divider',
  spacer: 'spacer',
  gallery: 'gallery',
  cover: 'cover',
};

export function registerEditorBlocks(
  editor: Editor,
  restaurant: RestaurantPageContext | null,
) {
  registerLayoutComponents(editor);

  for (const { id, ...block } of restaurantBlocks) {
    editor.BlockManager.add(id, {
      ...block,
      media: editorIconMarkup(blockIcons[id] ?? 'blocks'),
    });
  }
  registerRestaurantWidgets(editor, restaurant);
}
