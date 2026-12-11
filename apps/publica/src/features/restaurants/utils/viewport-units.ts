/** 100vh, 50dvh, 80svh, 100lvh… dentro de una hoja de estilos. */
const VIEWPORT_HEIGHT = /(-?(?:\d+\.?\d*|\.\d+))(?:d|s|l)?vh\b/gi;

/**
 * Sustituye las unidades `vh` de cada `<style>` por píxeles fijos (`vh` px por
 * unidad), para que la página no dependa del alto de su propio marco.
 */
export function freezeViewportUnits(html: string, vh: number) {
  const unit = `${Math.round(vh * 100) / 100}px`;
  return html.replace(
    /(<style[^>]*>)([\s\S]*?)(<\/style>)/gi,
    (_, open: string, css: string, close: string) =>
      open +
      css.replace(VIEWPORT_HEIGHT, (_m, n: string) => `calc(${n} * ${unit})`) +
      close,
  );
}
