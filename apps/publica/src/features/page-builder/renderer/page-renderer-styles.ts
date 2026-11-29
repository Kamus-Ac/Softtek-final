import { readDeclarations } from "../schemas/page-styles";
import { demoPresetRules } from "../theme/demo-preset-rules";
import { pageMediaQueries } from "../theme/page-preset";
import { restaurantWidgetStyles } from "../theme/restaurant-widget-canvas-styles";
import type { PageBlock, PageBreakpoint, PageDocumentV1, PageStyles } from "../types/page-document";

const containerName = "restaurant-page";

// These selectors and values are the trusted theme, separate from document-supplied declarations.
const contentTheme = demoPresetRules.map(({ selectors, selectorsAdd, style, mediaText }) => {
  const targets = selectors.map((selector) => `.${selector}`);
  if (selectorsAdd) targets.push(selectorsAdd === "body" ? "&" : selectorsAdd);
  const declarations = Object.entries(style).map(([property, value]) => `${property}: ${value};`).join(" ");
  const rule = `${targets.join(", ")} { ${declarations} }`;
  return mediaText ? `@container ${containerName} ${mediaText} { ${rule} }` : rule;
}).join("\n");

export function buildPageStyles(page: PageDocumentV1, instanceId: string) {
  const scope = `[data-page-renderer="${instanceId.replace(/[^a-zA-Z0-9_-]/g, "-")}"]`;
  const root = `${scope} > [data-page-root]`;
  const rules: Record<PageBreakpoint, string[]> = { base: [], tablet: [], mobile: [] };

  function add(selector: string, styles: PageStyles | undefined) {
    for (const breakpoint of ["base", "tablet", "mobile"] as const) {
      const declarations = styles?.[breakpoint];
      if (!declarations) continue;
      const css = Object.entries(readDeclarations(declarations, `styles.${breakpoint}`))
        .map(([property, value]) => {
          // vw refers to the editor iframe when authored. Here the document may be narrower than the window.
          const documentValue = property === "font-family" ? value : value.replace(/(\d)vw\b/gi, "$1cqw");
          return `${property}: ${documentValue};`;
        }).join(" ");
      if (css) rules[breakpoint].push(`${selector} { ${css} }`);
    }
  }

  function addBlocks(blocks: PageBlock[]) {
    for (const block of blocks) {
      // Block IDs have been checked by validatePageDocument.
      add(`${scope} [data-page-block="${block.id}"]`, block.styles);
      if ("children" in block) addBlocks(block.children);
    }
  }

  add(root, page.theme.styles);
  addBlocks(page.blocks);
  return `
${scope} {
  container: ${containerName} / inline-size;
  min-width: 0;
  contain: paint;
  isolation: isolate;
  overflow: clip;
}
:where(${root}), :where(${root}) :where(*) { all: revert; box-sizing: border-box; }
:where(${root}) {
  display: flow-root;
  margin: 0;
  line-height: normal;
  font-size: 1rem;
  background: white;
  ${contentTheme}
  ${restaurantWidgetStyles}
  .builder-menu-preview { pointer-events: auto; user-select: auto; }
  .builder-reservation-link { display: inline-block; padding: .25em .6em; border: 1px solid; border-radius: .25rem; }
}
${rules.base.join("\n")}
@container ${containerName} ${pageMediaQueries.tablet} {
${rules.tablet.join("\n")}
}
@container ${containerName} ${pageMediaQueries.mobile} {
${rules.mobile.join("\n")}
}`;
}
