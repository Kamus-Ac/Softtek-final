import type { Editor, ResetFromStringOptions } from 'grapesjs';
import { exportPageMarkup, pagePreview, type PageCode } from './page-export';
import {
  installWidget,
  widgetExportAttributes,
} from '../blocks/restaurant-widgets';
import {
  isRestaurantWidgetType,
  restaurantWidgetClass,
  type RestaurantPageContext,
  type WidgetPlacement,
} from '../types/restaurant-widgets';
import {
  widgetMarker,
  widgetMarkerPrefix,
} from '../utils/restaurant-widget-preview';

// Keep these limits and publishing allowlists aligned with services/pages.py.
const tags = new Set(
  'a p div span h1 h2 h3 h4 h5 h6 section article header footer nav main img ul ol li strong em br hr table thead tbody tr th td small blockquote'.split(
    ' ',
  ),
);
const sharedAttributes = new Set(['class', 'id', 'style']);
const tagAttributes = new Map([
  ['a', ['href', 'title', 'target', 'rel']],
  ['img', ['src', 'alt', 'width', 'height']],
]);
const unsafeHtml =
  /<\s*\/?\s*(script|iframe|object|embed|link|meta|base|style|template|noscript)\b|\son[a-z]+\s*=|javascript\s*:/i;
const unsafeCss =
  /@import\b|expression\s*\(|javascript\s*:|data\s*:\s*text\/html|<\s*\/?\s*(script|style|iframe)/i;
const controls = /[\u0000-\u0020\u007f]/g;

export function htmlFragment(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  return template;
}

export function isPublishableTag(tag: string) {
  return tags.has(tag);
}

function assertSafeCss(css: string) {
  const decoded = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\(?:\r\n|[\r\n\f])/g, '')
    .replace(
      /\\([\da-f]{1,6})(?:\r\n|[\t\n\f\r ])?|\\([^\r\n\f])/gi,
      (_, hex: string | undefined, char: string | undefined) => {
        const code = hex ? Number.parseInt(hex, 16) : 0;
        return hex
          ? String.fromCodePoint(code && code <= 0x10ffff ? code : 0xfffd)
          : (char ?? '');
      },
    );
  if (
    unsafeCss.test(css) ||
    unsafeCss.test(decoded) ||
    /javascript:|data:text\/html/i.test(decoded.replace(controls, ''))
  ) {
    throw new Error('El CSS contiene código no permitido.');
  }
}

function assertCssStructure(css: string) {
  const tokens =
    /\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|\\[\s\S]|\/\*|["'{}()[\]]/g;
  const expected: string[] = [];
  const closes: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
  for (const [token] of css.matchAll(tokens)) {
    if (closes[token]) expected.push(closes[token]);
    else if (
      token === '/*' ||
      token === '"' ||
      token === "'" ||
      ('})]'.includes(token) && expected.pop() !== token)
    )
      throw new Error(
        'Revisa las comillas, los comentarios y los delimitadores del CSS.',
      );
  }
  if (expected.length)
    throw new Error('El CSS contiene un bloque o una expresión sin cerrar.');
}

function isPublishedAttribute(tag: string, attribute: Attr) {
  const { name, value } = attribute;
  if (!sharedAttributes.has(name) && !tagAttributes.get(tag)?.includes(name))
    return false;
  if (name !== 'href' && name !== 'src') return true;
  const scheme = value
    .replace(controls, '')
    .match(/^([a-z][a-z\d+.-]*):/i)?.[1]
    .toLowerCase();
  return (
    !scheme ||
    (name === 'src'
      ? ['http', 'https']
      : ['http', 'https', 'mailto', 'tel']
    ).includes(scheme)
  );
}

function unsupportedMarkup(element: Element) {
  const tag = element.localName;
  const entries = tags.has(tag) ? [] : [`<${tag}>`];
  for (const attr of element.attributes) {
    if (!isPublishedAttribute(tag, attr))
      entries.push(`${tag}[${attr.name}=${attr.value}]`);
  }
  return entries;
}

export function validateHtml(html: string, original: string) {
  if (unsafeHtml.test(html))
    throw new Error('El HTML contiene código no permitido.');
  if (/<\s*(?:!doctype|\/?\s*(?:html|head|body)\b)/i.test(html)) {
    throw new Error(
      'Escribe un fragmento HTML sin etiquetas html, head ni body.',
    );
  }
  const template = htmlFragment(html);
  // Keep markup already present in a visual project (for example, a Button block).
  // New markup must stay within the publication allowlist.
  const legacy = new Map<string, number>();
  for (const element of htmlFragment(original).content.querySelectorAll('*')) {
    for (const entry of unsupportedMarkup(element))
      legacy.set(entry, (legacy.get(entry) ?? 0) + 1);
  }
  const identified = new Map<string, Element>();
  for (const element of template.content.querySelectorAll('*')) {
    if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
      throw new Error('Solo se admiten elementos HTML.');
    }
    for (const { name, value } of element.attributes) {
      if (
        name.startsWith('on') ||
        name.startsWith('data-gjs-') ||
        /javascript:/i.test(value.replace(controls, ''))
      ) {
        throw new Error(
          'El HTML contiene atributos o direcciones no permitidos.',
        );
      }
      if (name === 'style') assertSafeCss(value);
    }
    if (
      [...element.classList].some((token) =>
        token.startsWith(widgetMarkerPrefix),
      )
    ) {
      throw new Error('Los widgets se configuran desde el editor visual.');
    }
    for (const entry of unsupportedMarkup(element)) {
      const remaining = legacy.get(entry) ?? 0;
      if (!remaining)
        throw new Error(
          `La publicación no admite ese elemento o atributo en <${element.localName}>.`,
        );
      legacy.set(entry, remaining - 1);
    }
    if (element.hasAttribute('id')) {
      const { id } = element;
      if (!id || /\s/.test(id) || id in Object.prototype)
        throw new Error('El HTML contiene un ID no válido.');
      if (identified.has(id)) throw new Error(`El ID «${id}» está duplicado.`);
      identified.set(id, element);
    }
  }
  return { html: template.innerHTML, identified };
}

export function readProjectCode(editor: Editor): PageCode {
  return {
    html:
      editor.getWrapper()?.getInnerHTML({
        attributes: (component, attributes) => ({
          ...attributes,
          id: component.getId(),
        }),
      }) ?? '',
    css: editor.getCss({ avoidProtected: true, keepUnusedStyles: true }) || '',
  };
}

interface PageCodePatch {
  targetId?: string;
  cssPatch?: string;
  widgets: readonly WidgetPlacement[];
}

const importOptions: ResetFromStringOptions = {
  dataBindingImportPolicy: 'skip',
  updateOptions: {
    onAttributes: ({ component, item, options }) => {
      const attributes = { ...item.attributes };
      if (!component.get('attributes')?.id) delete attributes.id;
      component.setAttributes(attributes, options);
      component.setClass(item.classes ?? [], options);
      component.set('content', item.content ?? '', options);
    },
  },
};

export function preparePageCode(
  editor: Editor,
  code: PageCode,
  restaurant: RestaurantPageContext | null = null,
  patch?: PageCodePatch,
) {
  const wrapper = editor.getWrapper();
  if (!wrapper) throw new Error('El lienzo todavía está cargando.');
  if (code.html.length > 500_000 || code.css.length > 250_000) {
    throw new Error('El código supera el tamaño permitido.');
  }
  const original = readProjectCode(editor);
  const { html, identified } = validateHtml(code.html, original.html);
  assertSafeCss(code.css);
  assertCssStructure(code.css);
  const cssChanged = code.css !== original.css;
  const htmlChanged = code.html !== original.html;
  const rules = cssChanged ? editor.Parser.parseCss(code.css) : [];
  if (
    cssChanged &&
    code.css.replace(/\/\*[\s\S]*?\*\//g, '').trim() &&
    !rules.length
  ) {
    throw new Error('No se encontraron reglas CSS válidas.');
  }

  const originalIds = htmlFragment(original.html).content.querySelectorAll(
    '[id]',
  );
  const widgets = wrapper.findType((component) =>
    isRestaurantWidgetType(component.get('type')),
  );
  const additions = new Map(
    patch?.widgets.map((widget) => [widget.elementId, widget]),
  );
  for (const widget of widgets) {
    const element = identified.get(widget.getId());
    if (
      !element ||
      element.localName !== 'section' ||
      element.innerHTML.trim() ||
      !element.classList.contains(restaurantWidgetClass)
    ) {
      throw new Error(
        'Conserva los ID y el contenedor vacío de cada widget. Edita o elimina los widgets desde el lienzo.',
      );
    }
  }
  for (const [id, element] of identified) {
    const previous = editor.Components.getById(id);
    if (
      previous &&
      (!wrapper.contains(previous) ||
        previous.get('tagName') !== element.localName)
    ) {
      throw new Error(
        `El ID «${id}» pertenece a otro componente. Usa un ID nuevo para cambiar su etiqueta.`,
      );
    }
    if (
      patch &&
      element.classList.contains(restaurantWidgetClass) &&
      !isRestaurantWidgetType(previous?.get('type')) &&
      !additions.has(id)
    ) {
      throw new Error('La propuesta contiene un widget sin declarar.');
    }
  }
  for (const [id] of additions) {
    const element = identified.get(id);
    if (
      editor.Components.getById(id) ||
      !element ||
      element.localName !== 'section' ||
      element.innerHTML.trim() ||
      !element.classList.contains(restaurantWidgetClass)
    ) {
      throw new Error('El contenedor de un widget nuevo no es válido.');
    }
  }
  const target = patch?.targetId
    ? editor.Components.getById(patch.targetId)
    : undefined;
  const sourceTarget = patch?.targetId
    ? identified.get(patch.targetId)
    : undefined;
  const targetMarkup = sourceTarget
    ? editor.Parser.parseHtml(sourceTarget.outerHTML).html
    : undefined;
  if (
    patch?.targetId &&
    (!target || !sourceTarget || !targetMarkup || Array.isArray(targetMarkup))
  ) {
    throw new Error('No se encontró el componente seleccionado.');
  }
  const patchRules = patch?.cssPatch
    ? editor.Parser.parseCss(patch.cssPatch)
    : [];
  const replacements = htmlChanged
    ? [...originalIds].filter(({ id }) => !identified.has(id)).length
    : 0;
  const snapshot = structuredClone(editor.getProjectData());
  const previousProject = JSON.stringify(snapshot);
  const wasDirty = editor.getDirtyCount() > 0;
  const previewMarkup = htmlFragment(html);
  const previewIds = new Map(
    [...previewMarkup.content.querySelectorAll('[id]')].map((element) => [
      element.id,
      element,
    ]),
  );
  if (
    patch &&
    [
      ...previewMarkup.content.querySelectorAll('.' + restaurantWidgetClass),
    ].some((node) => !node.id)
  ) {
    throw new Error('Todos los widgets deben conservar su ID.');
  }
  for (const widget of widgets) {
    const element = previewIds.get(widget.getId())!;
    const { class: classes } = widgetExportAttributes(widget, {
      class: element.className,
    });
    if (typeof classes === 'string') element.className = classes;
  }
  for (const [id, widget] of additions) {
    previewIds.get(id)?.classList.add(widgetMarker(widget));
  }

  return {
    markup: { html, css: code.css },
    preview: pagePreview(
      exportPageMarkup(editor, {
        html: previewMarkup.innerHTML,
        css: (editor.getConfig().protectedCss || '') + code.css,
      }),
      restaurant,
    ),
    replacements,
    apply(confirmReplacement = false) {
      if (replacements && !confirmReplacement) {
        throw new Error(
          'Confirma el reemplazo de los componentes antes de aplicar.',
        );
      }
      if (JSON.stringify(editor.getProjectData()) !== previousProject) {
        throw new Error(
          'El proyecto cambió. Vuelve a validar el código antes de aplicar.',
        );
      }
      try {
        let movesPending = true;
        const resetOptions: ResetFromStringOptions = {
          ...importOptions,
          updateOptions: {
            onAttributes: (change) => {
              if (movesPending) {
                movesPending = false;
                // GrapesJS has resolved the incoming IDs at this point. Detach
                // moved models before it resets the old parents' collections.
                for (const [id, element] of identified) {
                  if (
                    sourceTarget &&
                    (element === sourceTarget ||
                      !sourceTarget.contains(element))
                  )
                    continue;
                  const model = editor.Components.getById(id);
                  const parent = model?.parent();
                  const nextParent = element.parentElement
                    ? editor.Components.getById(element.parentElement.id)
                    : wrapper;
                  if (parent && parent !== nextParent)
                    model.remove({ temporary: true });
                }
              }
              importOptions.updateOptions?.onAttributes?.(change);
            },
          },
        };
        if (
          target &&
          sourceTarget &&
          targetMarkup &&
          !Array.isArray(targetMarkup)
        ) {
          if (htmlChanged) {
            importOptions.updateOptions?.onAttributes?.({
              component: target,
              item: targetMarkup,
              attributes: targetMarkup.attributes ?? {},
              options: {
                parsedImportSource: 'html',
                dataBindingImportPolicy: 'skip',
              },
            });
            if (targetMarkup.style && Object.keys(targetMarkup.style).length) {
              target.addStyle(targetMarkup.style);
            }
            target
              .components()
              .resetFromString(sourceTarget.innerHTML, resetOptions);
          }
          for (const widget of additions.values())
            installWidget(editor, widget);
          if (patchRules.length)
            editor.Css.addCollection(patchRules, { extend: 1 });
        } else {
          if (cssChanged) editor.setStyle(rules);
          // GrapesJS reconciles existing models by ID, including editor-only properties.
          if (htmlChanged)
            wrapper.components().resetFromString(html, resetOptions);
          for (const widget of additions.values())
            installWidget(editor, widget);
        }
      } catch (error) {
        editor.UndoManager.skip(() => editor.loadProjectData(snapshot));
        editor.UndoManager.clear();
        if (!wasDirty) editor.clearDirtyCount();
        throw new Error(
          'No se pudo importar el código. Se recuperó el proyecto anterior.',
          { cause: error },
        );
      }
    },
  };
}
