import type {
  BlockProperties,
  Component,
  ComponentDefinition,
  Editor,
} from 'grapesjs';
import { compositionStyles } from '../theme/composition-styles';

const columnsType = 'layout-columns';
const columnType = 'layout-column';

function columns(count: 2 | 3): ComponentDefinition {
  return {
    type: columnsType,
    classes: ['builder-columns', `builder-columns--${count}`],
    components: Array.from({ length: count }, () => ({ type: columnType })),
  };
}

export const restaurantBlocks: (BlockProperties & { id: string })[] = [
  {
    id: 'hero',
    label: 'Portada',
    category: 'Secciones',
    content:
      '<section style="padding:60px;text-align:center;background:#235638;color:white"><h1>Tu restaurante</h1><p>Una experiencia para compartir.</p></section>',
  },
  {
    id: 'text',
    label: 'Historia',
    category: 'Secciones',
    content:
      '<section style="padding:32px"><h2>Nuestra historia</h2><p>Escribe aquí tu historia.</p></section>',
  },
  {
    id: 'menu',
    label: 'Menú',
    category: 'Secciones',
    content:
      '<section style="padding:32px"><h2>Especialidades</h2><p>El menú y la reserva están disponibles debajo de tu página.</p></section>',
  },
  {
    id: 'contact',
    label: 'Contacto',
    category: 'Secciones',
    content:
      '<footer style="padding:32px"><h2>Visítanos</h2><p>Dirección y horarios del restaurante.</p></footer>',
  },
  {
    id: 'heading',
    label: 'Encabezado',
    category: 'Contenido',
    content: '<h2>Título de sección</h2>',
  },
  {
    id: 'paragraph',
    label: 'Texto',
    category: 'Contenido',
    content: '<p>Escribe tu texto aquí.</p>',
  },
  {
    id: 'image',
    label: 'Imagen',
    category: 'Contenido',
    content: { type: 'image' },
    activate: true,
  },
  {
    id: 'button',
    label: 'Botón',
    category: 'Contenido',
    content: '<button type="button">Botón de ejemplo</button>',
  },
  {
    id: 'section',
    label: 'Sección',
    category: 'Estructura',
    content: {
      tagName: 'section',
      name: 'Sección',
      classes: ['builder-section'],
      styles: compositionStyles.section,
      components: '<h2>Nueva sección</h2>',
    },
  },
  {
    id: 'container',
    label: 'Contenedor',
    category: 'Estructura',
    content: {
      tagName: 'div',
      name: 'Contenedor',
      classes: ['builder-container'],
      styles: compositionStyles.container,
    },
  },
  {
    id: 'columns-2',
    label: 'Dos columnas',
    category: 'Estructura',
    content: columns(2),
  },
  {
    id: 'columns-3',
    label: 'Tres columnas',
    category: 'Estructura',
    content: columns(3),
  },
  {
    id: 'divider',
    label: 'Separador',
    category: 'Estructura',
    content: {
      tagName: 'hr',
      classes: ['builder-divider'],
      styles: compositionStyles.divider,
      void: true,
      droppable: false,
    },
  },
  {
    id: 'spacer',
    label: 'Espaciador',
    category: 'Estructura',
    content: {
      tagName: 'div',
      name: 'Espaciador',
      classes: ['builder-spacer'],
      styles: compositionStyles.spacer,
      attributes: { 'aria-hidden': 'true' },
      droppable: false,
      stylable: ['height'],
    },
  },
  {
    id: 'gallery',
    label: 'Galería',
    category: 'Multimedia',
    content: {
      tagName: 'div',
      name: 'Galería',
      classes: ['builder-gallery'],
      styles: compositionStyles.gallery,
    },
  },
  {
    id: 'cover',
    label: 'Portada modular',
    category: 'Restaurante',
    content: {
      tagName: 'header',
      name: 'Portada',
      classes: ['builder-cover'],
      styles: compositionStyles.cover,
      components: [
        '<h1>Nombre del restaurante</h1>',
        '<p>Presenta tu restaurante.</p>',
      ],
    },
  },
];

export function registerLayoutComponents(editor: Editor) {
  editor.on('component:create', (component) => {
    // Reapply this built-in policy on load. The editor omits callbacks from project JSON.
    if (
      component.getClasses().includes('builder-gallery') &&
      component.get('droppable') === true
    ) {
      component.set('droppable', (source: Component) => source.is('image'), {
        silent: true,
      });
    }
  });
  editor.Components.addType(columnsType, {
    model: {
      defaults: {
        name: 'Grupo de columnas',
        styles: compositionStyles.columns,
        droppable: '.builder-column',
      },
    },
  });
  editor.Components.addType(columnType, {
    model: {
      defaults: {
        name: 'Columna',
        classes: ['builder-column'],
        draggable: '.builder-columns',
        removable: false,
        copyable: false,
      },
    },
  });
}
