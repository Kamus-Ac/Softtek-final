import type { Editor } from 'grapesjs';
import { widgetExportAttributes } from '../blocks/restaurant-widgets';
import {
  populateRestaurantWidgets,
  restaurantWidgetCss,
} from '../utils/restaurant-widget-preview';
import type { RestaurantPageContext } from '../types/restaurant-widgets';

export interface PageCode {
  html: string;
  css: string;
}

const rootClass = 'zomak-page-root';
const rootSelector = `div:where(.${rootClass})`;
const bodySelector =
  /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\[(?:[^\]\\]|\\.)*\])|((?:^|[\s(,>+~])(?:html|:root)\s*>\s*)body(?=\s*>|[.#:\[])|(^|[\s(,>+~])body(?=\s*>|[.#:\[])/gi;

function projectRootStyles(css: string) {
  // Let the server reject disallowed input in its original form.
  if (
    /@import\b|expression\s*\(|javascript\s*:|data\s*:\s*text\/html|<\s*\/?\s*(script|style|iframe)/i.test(
      css,
    )
  )
    return css;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  function project(rules: CSSRuleList) {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        const original = rule.selectorText;
        const projected = original.replace(
          bodySelector,
          (_, literal, documentPrefix, prefix) =>
            literal ??
            (documentPrefix
              ? `${documentPrefix}:where(body) > ${rootSelector}`
              : `${prefix}${rootSelector}`),
        );
        if (projected !== original)
          rule.selectorText = `${original}, ${projected}`;
      }
      if ('cssRules' in rule) project((rule as CSSGroupingRule).cssRules);
    }
  }
  project(sheet.cssRules);
  return (
    'body{margin:0}' +
    [...sheet.cssRules].map((rule) => rule.cssText).join('\n')
  );
}

export function exportPageMarkup(
  editor: Editor,
  proposal?: PageCode,
): PageCode {
  const wrapper = editor.getWrapper();
  const html =
    proposal?.html ??
    wrapper?.getInnerHTML({ attributes: widgetExportAttributes }) ??
    '';
  const css = proposal?.css ?? editor.getCss() ?? '';
  const attributes = wrapper?.getAttrToHTML();
  // The public renderer supplies the body. Only keep a content wrapper when
  // it carries attributes that affect styling.
  if (
    !attributes ||
    !['class', 'id', 'style'].some((name) => attributes[name])
  ) {
    return { html, css };
  }
  const container = document.createElement('div');
  for (const name of ['class', 'id', 'style']) {
    if (attributes[name]) container.setAttribute(name, attributes[name]);
  }
  container.classList.add(rootClass);
  const opening = container.outerHTML.slice(0, -'</div>'.length);
  return { html: opening + html + '</div>', css: projectRootStyles(css) };
}

export function pagePreview(
  { html, css }: PageCode,
  restaurant: RestaurantPageContext | null = null,
) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' https: http: data: blob:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
    <style>${restaurantWidgetCss}${css}</style></head><body>${populateRestaurantWidgets(html, restaurant)}</body></html>`;
}
