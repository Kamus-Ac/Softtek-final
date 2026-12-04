import type { Editor } from 'grapesjs';
import { readProjectWidgets } from '../blocks/restaurant-widgets';
import { readRestaurantWidgetOptions } from '../schemas/restaurant-widgets';
import { allowKeys, readRecord, readText } from '../schemas/page-values';
import {
  isRestaurantWidgetType,
  type RestaurantPageContext,
  type WidgetPlacement,
} from '../types/restaurant-widgets';
import {
  htmlFragment,
  isPublishableTag,
  preparePageCode,
  readProjectCode,
  validateHtml,
} from './page-code';

export type AiScope = 'page' | 'component';
const elementId = /^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/;
const componentType = /^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/;

export function getAiSelection(editor: Editor) {
  const selected = editor.getSelected();
  if (!selected || !editor.getWrapper()?.contains(selected)) return null;
  const id = selected.getId();
  const tag = selected.get('tagName') ?? '';
  const type = selected.get('type');
  if (!elementId.test(id) || !isPublishableTag(tag)) return null;
  return {
    id,
    tag,
    label: selected.getName(),
    type: type && componentType.test(type) ? type : undefined,
  };
}

export function projectFingerprint(editor: Editor) {
  return JSON.stringify(editor.getProjectData());
}

export function captureAiContext(
  editor: Editor,
  scope: AiScope,
  instruction: string,
  style: string,
) {
  const selected = scope === 'component' ? getAiSelection(editor) : null;
  if (scope === 'component' && !selected)
    throw new Error('Selecciona un componente publicable del lienzo.');
  const code = readProjectCode(editor);
  const device = editor.getDevice();
  const widgets = readProjectWidgets(editor);
  const request = {
    scope,
    instruction,
    ...code,
    widgets,
    ...(selected && { component: { id: selected.id, type: selected.type } }),
    preferences: {
      device: device === 'tablet' || device === 'mobile' ? device : 'desktop',
      style,
    },
  };
  return { request, selected, code, fingerprint: projectFingerprint(editor) };
}

type Context = ReturnType<typeof captureAiContext>;

function validatePatchSelectors(selector: string, id: string) {
  // CSSOM has already parsed the selector. Only inspect separators at its top level.
  let depth = 0;
  let start = 0;
  const prefix = new RegExp(`^#${id}(?![\\w-])`);
  for (const match of selector.matchAll(
    /\\[\s\S]|"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|[()[\],+~|]/g,
  )) {
    const token = match[0];
    if (token === '(' || token === '[') depth += 1;
    if (token === ')' || token === ']') depth -= 1;
    if (depth !== 0) continue;
    if (token === '+' || token === '~' || token === '|')
      throw new Error('El CSS de la propuesta afecta a otro componente.');
    if (token === ',') {
      if (!prefix.test(selector.slice(start, match.index).trim()))
        throw new Error(
          'El CSS debe quedar dentro del componente seleccionado.',
        );
      start = match.index + 1;
    }
  }
  if (!prefix.test(selector.slice(start).trim()))
    throw new Error('El CSS debe quedar dentro del componente seleccionado.');
}

function validateScopedCss(css: string, id: string) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  function inspect(rules: CSSRuleList) {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        validatePatchSelectors(rule.selectorText, id);
        if (rule.cssRules?.length)
          throw new Error('El CSS de selección no admite reglas anidadas.');
      } else if (
        'cssRules' in rule &&
        /^@(media|supports|container)\b/i.test(rule.cssText)
      ) {
        inspect((rule as CSSGroupingRule).cssRules);
      } else {
        throw new Error('El CSS de selección contiene una regla global.');
      }
    }
  }
  if (!sheet.cssRules.length && css.replace(/\/\*[\s\S]*?\*\//g, '').trim()) {
    throw new Error('El CSS de selección no contiene reglas válidas.');
  }
  inspect(sheet.cssRules);
}

function readWidgetPlacements(input: unknown): WidgetPlacement[] {
  if (!Array.isArray(input) || input.length > 24)
    throw new Error('El manifiesto de widgets no es válido.');
  const ids = new Set<string>();
  return input.map((entry: unknown) => {
    const widget = readRecord(entry, 'widget');
    allowKeys(widget, ['elementId', 'type', 'options'], 'widget');
    const { elementId: id, type } = widget;
    if (
      typeof id !== 'string' ||
      !elementId.test(id) ||
      ids.has(id) ||
      !isRestaurantWidgetType(type)
    ) {
      throw new Error(
        'La propuesta contiene un ID o tipo de widget no válido.',
      );
    }
    ids.add(id);
    const options = readRestaurantWidgetOptions(
      type,
      widget.options,
      'widget.options',
    );
    const values: Record<string, string | boolean> = options;
    if (
      type === 'restaurant-availability' &&
      ['date', 'time', 'guests'].some((key) => values[key])
    ) {
      throw new Error(
        'Configura fecha, hora y personas desde el widget de disponibilidad.',
      );
    }
    return { elementId: id, type, options } as WidgetPlacement;
  });
}

export function validateAiProposal(
  editor: Editor,
  context: Context,
  input: unknown,
  restaurant: RestaurantPageContext | null,
) {
  if (projectFingerprint(editor) !== context.fingerprint)
    throw new Error(
      'El borrador cambió desde el envío. Genera otra propuesta.',
    );
  const response = readRecord(input, 'propuesta');
  allowKeys(
    response,
    ['scope', 'summary', 'html', 'css', 'widgets'],
    'propuesta',
  );
  if (response.scope !== context.request.scope)
    throw new Error('La propuesta tiene un alcance distinto al solicitado.');
  const summary = readText(response.summary, 'Resumen', 600).trim();
  let html = readTextCode(response.html, 500_000);
  let css = readTextCode(response.css, 250_000);
  if (!summary || !htmlFragment(html).content.firstElementChild)
    throw new Error('La propuesta está incompleta.');
  const widgets = readWidgetPlacements(response.widgets);
  const selected = context.selected;
  let cssPatch: string | undefined;
  if (selected) {
    const fragment = htmlFragment(validateHtml(html, context.code.html).html);
    const root = fragment.content.firstElementChild;
    if (
      fragment.content.children.length !== 1 ||
      root?.id !== selected.id ||
      root.localName !== selected.tag ||
      [...fragment.content.childNodes].some(
        (node) =>
          node !== root &&
          (node.nodeType !== Node.TEXT_NODE || node.textContent?.trim()),
      )
    ) {
      throw new Error(
        'La propuesta debe conservar la raíz del componente seleccionado.',
      );
    }
    const current = htmlFragment(context.code.html);
    const target = current.content.querySelector('#' + CSS.escape(selected.id));
    if (!target)
      throw new Error('No se encontró el componente en el borrador.');
    const removed = new Set([
      selected.id,
      ...[...target.querySelectorAll('[id]')].map((node) => node.id),
    ]);
    const outside = new Set(
      [...current.content.querySelectorAll('[id]')]
        .map((node) => node.id)
        .filter((id) => !removed.has(id)),
    );
    if (
      [...root.querySelectorAll('[id]')].some((node) => outside.has(node.id))
    ) {
      throw new Error('La propuesta reutiliza un ID de otro componente.');
    }
    const localWidgets = [...root.querySelectorAll('[id]')].map(
      (node) => node.id,
    );
    if (widgets.some((widget) => !localWidgets.includes(widget.elementId))) {
      throw new Error(
        'Los widgets nuevos deben quedar dentro de la selección.',
      );
    }
    target.replaceWith(root);
    html = current.innerHTML;
    cssPatch = css;
    validateScopedCss(cssPatch, selected.id);
    css = cssPatch ? context.code.css + '\n' + cssPatch : context.code.css;
  }
  const prepared = preparePageCode(editor, { html, css }, restaurant, {
    targetId: selected?.id,
    cssPatch,
    widgets,
  });
  return { summary, prepared };
}

function readTextCode(value: unknown, max: number) {
  if (typeof value !== 'string' || value.length > max)
    throw new Error('El código de la propuesta supera el límite permitido.');
  return value;
}
