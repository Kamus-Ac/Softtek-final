import type { Component, Editor } from 'grapesjs';
import { editorIconMarkup, type IconName } from '../editor/components/icons';
import {
  getRestaurantWidgetDefaults,
  getRestaurantWidgetFields,
  restaurantWidgetClass,
  restaurantWidgets,
  isRestaurantWidgetType,
  type RestaurantPageContext,
  type RestaurantWidgetBlock,
  type RestaurantWidgetType,
  type WidgetPlacement,
} from '../types/restaurant-widgets';
import { readRestaurantWidgetOptions } from '../schemas/restaurant-widgets';
import {
  restaurantWidgetHtml,
  widgetMarker,
} from '../utils/restaurant-widget-preview';

const widgetIcons: Record<RestaurantWidgetType, IconName> = {
  'restaurant-menu': 'menu',
  'restaurant-hours': 'hours',
  'restaurant-location': 'location',
  'restaurant-contact': 'contact',
  'restaurant-availability': 'availability',
  'restaurant-reservation': 'reservation',
};

function readWidget(
  model: Component,
  type: RestaurantWidgetType,
): RestaurantWidgetBlock {
  const values = Object.fromEntries(
    getRestaurantWidgetFields(type).map(([key]) => [key, model.get(key)]),
  );
  return {
    type,
    options: readRestaurantWidgetOptions(type, values, type),
  } as RestaurantWidgetBlock;
}

export function readProjectWidgets(editor: Editor): WidgetPlacement[] {
  return (
    editor
      .getWrapper()
      ?.findType((component) =>
        isRestaurantWidgetType(component.get('type')),
      ) ?? []
  ).flatMap((model) => {
    const type: unknown = model.get('type');
    return isRestaurantWidgetType(type)
      ? [{ elementId: model.getId(), ...readWidget(model, type) }]
      : [];
  });
}

export function installWidget(editor: Editor, widget: WidgetPlacement) {
  const placeholder = editor.Components.getById(widget.elementId);
  const siblings = placeholder?.parent()?.components();
  if (!placeholder || !siblings || placeholder.get('tagName') !== 'section') {
    throw new Error('No se encontró el contenedor de un widget nuevo.');
  }
  const at = siblings.models.indexOf(placeholder);
  const definition = {
    ...widget.options,
    type: widget.type,
    tagName: 'section',
    classes: placeholder.getClasses(),
    attributes: placeholder.getAttributes({ noClass: true, noStyle: true }),
    style: placeholder.getStyle({ inline: true }),
  };
  // Keep ID-scoped styles, including responsive rules, while replacing the placeholder.
  placeholder.remove({ keepIds: [widget.elementId] });
  const model = siblings.add(definition, { at });
  if (model?.getId() !== widget.elementId || !model.is(widget.type)) {
    throw new Error('No se pudo registrar el widget en el lienzo.');
  }
}

export function widgetExportAttributes(
  model: Component,
  attributes: Record<string, unknown>,
) {
  const type: unknown = model.get('type');
  if (!isRestaurantWidgetType(type)) return attributes;
  return {
    ...attributes,
    class: [attributes.class, widgetMarker(readWidget(model, type))]
      .filter(Boolean)
      .join(' '),
  };
}

export function registerRestaurantWidgets(
  editor: Editor,
  context: RestaurantPageContext | null,
) {
  for (const type of Object.keys(restaurantWidgets) as RestaurantWidgetType[]) {
    const { label } = restaurantWidgets[type];
    const entries = getRestaurantWidgetFields(type);
    const changeEvents = entries.map(([key]) => `change:${key}`).join(' ');

    function render(root: HTMLElement, model: Component) {
      try {
        root.innerHTML = restaurantWidgetHtml(readWidget(model, type), context);
      } catch {
        root.textContent = 'Revisa las opciones del widget.';
      }
    }

    editor.Components.addType(type, {
      model: {
        init(this: Component) {
          if (!this.get('attributes')?.id)
            this.setId(this.getId(), { silent: true });
        },
        defaults: {
          ...getRestaurantWidgetDefaults(type),
          tagName: 'section',
          name: label,
          classes: [restaurantWidgetClass],
          editable: false,
          droppable: false,
          traits: entries.map(([name, field]) => ({
            name,
            type: field.type,
            label: field.label,
            changeProp: true,
            ...(field.type === 'select' && {
              options: field.options.map((entry) => ({ ...entry })),
            }),
          })),
        },
      },
      view: {
        init() {
          this.listenTo(this.model, changeEvents, () =>
            render(this.el, this.model),
          );
        },
        onRender({ el, model }) {
          render(el, model);
        },
      },
    });
    editor.BlockManager.add(type, {
      label,
      category: 'Restaurante',
      media: editorIconMarkup(widgetIcons[type]),
      content: { type },
    });
  }
}
