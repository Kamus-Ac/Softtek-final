export const restaurantWidgetClass = 'builder-restaurant-widget';

// Data from the current public profile. The widget model stores only its options.
export interface RestaurantPageContext {
  name: string;
  city: string;
  address: string;
  description: string;
  openingTime: string;
  closingTime: string;
  /** Origen de la web pública, para fotos con ruta (/platillos/…) fuera de ella. */
  photoOrigin?: string;
  menu?: readonly {
    name: string;
    category: string;
    description: string;
    priceCents: number;
    /** https://… o ruta de la web pública (ver photoOrigin). */
    imageUrl?: string;
  }[];
}

const select = <T extends string>(
  label: string,
  initial: T,
  options: readonly { id: T; label: string }[],
) => ({ type: 'select', label, initial, options }) as const;
const layout = select<'list' | 'compact'>('Distribución', 'list', [
  { id: 'list', label: 'Lista' },
  { id: 'compact', label: 'Compacta' },
]);
const text = (label: string, initial: string) =>
  ({ type: 'text', label, initial }) as const;
const checkbox = (label: string) =>
  ({ type: 'checkbox', label, initial: true }) as const;

export const restaurantWidgets = {
  'restaurant-menu': {
    label: 'Menú dinámico',
    fields: {
      menuTitle: text('Título', 'Menú'),
      menuLayout: select<'list' | 'grid'>('Distribución', 'list', [
        { id: 'list', label: 'Lista' },
        { id: 'grid', label: 'Cuadrícula' },
      ]),
      showDescriptions: checkbox('Mostrar descripciones'),
    },
  },
  'restaurant-hours': {
    label: 'Horarios comerciales',
    fields: { heading: text('Título', 'Horarios comerciales'), layout },
  },
  'restaurant-location': {
    label: 'Ubicación',
    fields: {
      heading: text('Título', 'Ubicación'),
      layout,
      showCity: checkbox('Mostrar ciudad'),
    },
  },
  'restaurant-contact': {
    label: 'Contacto del restaurante',
    fields: { heading: text('Título', 'Contacto'), layout },
  },
  'restaurant-availability': {
    label: 'Disponibilidad',
    fields: {
      heading: text('Título', 'Disponibilidad'),
      layout,
      date: text('Fecha (AAAA-MM-DD)', ''),
      time: text('Hora local (HH:MM)', ''),
      guests: text('Personas (1–30)', ''),
    },
  },
  'restaurant-reservation': {
    label: 'Reservaciones',
    fields: {
      heading: text('Título', 'Reservaciones'),
      description: text(
        'Descripción editorial',
        'Elige una fecha y reserva tu mesa.',
      ),
      buttonText: text('Texto del botón', 'Reservar mesa'),
      alignment: select<'left' | 'center' | 'right'>('Alineación', 'left', [
        { id: 'left', label: 'Izquierda' },
        { id: 'center', label: 'Centro' },
        { id: 'right', label: 'Derecha' },
      ]),
    },
  },
} as const;

export type RestaurantWidgetType = keyof typeof restaurantWidgets;
type OptionValue<F> = F extends { type: 'checkbox' }
  ? boolean
  : F extends { options: readonly { id: infer Value }[] }
    ? Value
    : string;
export type RestaurantWidgetOptions<T extends RestaurantWidgetType> = {
  -readonly [K in keyof (typeof restaurantWidgets)[T]['fields']]: OptionValue<
    (typeof restaurantWidgets)[T]['fields'][K]
  >;
};
export type RestaurantWidgetBlock = {
  [T in RestaurantWidgetType]: { type: T; options: RestaurantWidgetOptions<T> };
}[RestaurantWidgetType];

export type WidgetPlacement = RestaurantWidgetBlock & { elementId: string };

export function isRestaurantWidgetType(
  value: unknown,
): value is RestaurantWidgetType {
  return typeof value === 'string' && Object.hasOwn(restaurantWidgets, value);
}

type WidgetField = { label: string } & (
  | { type: 'text'; initial: string }
  | { type: 'checkbox'; initial: boolean }
  | {
      type: 'select';
      initial: string;
      options: readonly { id: string; label: string }[];
    }
);

export function getRestaurantWidgetFields(type: RestaurantWidgetType) {
  return Object.entries<WidgetField>(restaurantWidgets[type].fields);
}

export function getRestaurantWidgetDefaults(type: RestaurantWidgetType) {
  return Object.fromEntries(
    getRestaurantWidgetFields(type).map(([key, field]) => [key, field.initial]),
  );
}
