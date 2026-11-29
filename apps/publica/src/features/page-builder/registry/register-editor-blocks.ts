import type { Editor } from "grapesjs";
import { registerLayoutComponents, restaurantBlocks } from "../blocks/restaurant-blocks";
import { menuWidgetType, registerMenuWidget } from "../blocks/restaurant-menu";
import { registerRestaurantWidgets } from "../blocks/restaurant-widgets";
import type { RestaurantPageContext } from "../types/restaurant-widgets";

export function registerEditorBlocks(editor: Editor, context: RestaurantPageContext | null) {
  registerLayoutComponents(editor);
  registerMenuWidget(editor, context);

  for (const block of restaurantBlocks) {
    editor.BlockManager.add(block.id, block);
  }
  editor.BlockManager.add(menuWidgetType, {
    label: "Menú dinámico experimental",
    category: "Restaurante",
    content: { type: menuWidgetType },
  });
  registerRestaurantWidgets(editor, context);
}
