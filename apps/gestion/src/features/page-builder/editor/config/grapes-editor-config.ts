import type { Component, Editor, EditorConfig, ProjectData } from 'grapesjs';
import es from 'grapesjs/locale/es.mjs';
import { registerEditorBlocks } from '../../registry/register-editor-blocks';
import { pageDeviceWidths } from '../../theme/page-preset';
import { editorStyleSectors } from './editor-style-sectors';
import type { RestaurantPageContext } from '../../types/restaurant-widgets';
import { restaurantWidgetCss } from '../../utils/restaurant-widget-preview';
import { editorIconMarkup, type IconName } from '../components/icons';

const canvasIcons = {
  close: 'close',
  move: 'move',
  plus: 'plus',
  caret: 'chevron',
  delete: 'delete',
  copy: 'copy',
  arrowUp: 'arrowUp',
  chevron: 'chevron',
  eye: 'preview',
  eyeOff: 'eyeOff',
} satisfies Record<string, IconName>;

const textTools = {
  bold: 'Negrita',
  italic: 'Cursiva',
  underline: 'Subrayado',
  strikethrough: 'Tachado',
} as const;

function cancelPendingDragCleanup(editor: Editor) {
  const { shallow, events } = editor.Components;
  if (!shallow) return;

  // GrapesJS 0.23.9 leaves a debounced reset on its temporary drag wrapper after destroy.
  // Cancel that reset before GrapesJS tears down the wrapper's canvas.
  type DebouncedListener = { callback: (() => void) & { cancel?: () => void } };
  const { _events: listeners } = shallow as Component & {
    _events?: Record<string, DebouncedListener[]>;
  };
  for (const event of [events.update, events.updateInside]) {
    for (const { callback } of listeners?.[event] ?? []) {
      if (!callback.cancel) continue;
      callback.cancel();
      shallow.off(event, callback);
    }
  }
}

export interface EditorMounts {
  canvas: HTMLElement;
  blocks: HTMLElement;
  layers: HTMLElement;
  styles: HTMLElement;
  traits: HTMLElement;
}

export function createGrapesEditorConfig(
  mounts: EditorMounts,
  projectData: ProjectData,
  restaurant: RestaurantPageContext | null,
): EditorConfig {
  return {
    container: mounts.canvas,
    height: '100%',
    width: '100%',
    panels: { defaults: [] },
    cssIcons: '',
    icons: Object.fromEntries(
      Object.entries(canvasIcons).map(([key, icon]) => [
        key,
        editorIconMarkup(icon, 16),
      ]),
    ),
    projectData,
    storageManager: false,
    noticeOnUnload: false,
    telemetry: false,
    jsInHtml: false,
    canvasCss:
      restaurantWidgetCss + '.zomak-widget-content { pointer-events: none; }',
    nativeDnD: false,
    i18n: { locale: 'es', detectLocale: false, messages: { es } },
    parser: {
      optionsHtml: {
        allowScripts: false,
        allowUnsafeAttr: false,
        allowUnsafeAttrValue: false,
      },
    },
    canvas: {
      scripts: [],
      allowExternalDrop: false,
      // Keep image sources from existing drafts visible while isolating active content.
      frameContent: `<!DOCTYPE html><html lang="es"><head>
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' https: http: data: blob:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
        </head><body></body></html>`,
    },
    richTextEditor: {
      actions: Object.keys(textTools),
      onPaste: ({ ev, rte }) => {
        ev.preventDefault();
        const text = ev.clipboardData?.getData('text/plain');
        if (text) rte.exec('insertText', text);
      },
    },
    assetManager: {
      upload: false,
      embedAsBase64: false,
    },
    blockManager: { appendTo: mounts.blocks, appendOnClick: true },
    layerManager: { appendTo: mounts.layers },
    traitManager: { appendTo: mounts.traits },
    deviceManager: {
      devices: [
        { id: 'desktop', name: 'Escritorio', width: '' },
        {
          id: 'tablet',
          name: 'Tablet',
          width: pageDeviceWidths.tablet,
          widthMedia: pageDeviceWidths.tablet,
        },
        {
          id: 'mobile',
          name: 'Móvil',
          width: pageDeviceWidths.mobile,
          widthMedia: pageDeviceWidths.mobile,
        },
      ],
    },
    selectorManager: { componentFirst: true },
    styleManager: { appendTo: mounts.styles, sectors: editorStyleSectors },
    plugins: [
      (editor) => registerEditorBlocks(editor, restaurant),
      (editor) => {
        editor.on('load', () => {
          const textEditor = editor.RichTextEditor;
          for (const name of Object.keys(
            textTools,
          ) as (keyof typeof textTools)[]) {
            const action = textEditor.remove(name);
            if (!action) continue;
            textEditor.add(name, {
              ...action,
              icon: editorIconMarkup(name, 16),
              attributes: {
                title: textTools[name],
                'aria-label': textTools[name],
              },
            });
          }
        });
        editor.I18n.addMessages({
          es: { styleManager: { sectors: { layout: 'Distribución' } } },
        });
        editor.on('canvas:frame:load:head', ({ window }) => {
          // Block native drops into contenteditable. GrapesJS uses its own sorter for internal drags.
          window.document.addEventListener(
            'drop',
            (event) => event.preventDefault(),
            true,
          );
        });
        editor.on('destroy', () => cancelPendingDragCleanup(editor));
      },
    ],
  };
}
