import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./helpers/page-renderer-loader.mjs";

const { PageRenderer } = await import("../src/features/page-builder/renderer/PageRenderer.tsx");
const { validateDemoDraftContent } = await import("../src/features/page-builder/schemas/page-draft.ts");
const { demoPresetRules } = await import("../src/features/page-builder/theme/demo-preset-rules.ts");
const { pageImageResource, pageThemePreset } = await import("../src/features/page-builder/theme/page-preset.ts");
const { getRestaurantWidgetDefaults } = await import("../src/features/page-builder/types/restaurant-widgets.ts");

const restaurantId = "rest-casa-oliva";
const text = (value) => [{ type: "text", value }];
const block = (type, id, props = {}) => ({ type, id, ...props });
const image = (id) => block("image", id, { resource: pageImageResource, alt: "Ilustración del plato" });
const chapter = (id, level, value) => block("heading", id, { level, content: text(value) });
const column = (id, children = []) => block("column", id, { children });
const widget = (type, settings) => block(type, type, { options: { ...getRestaurantWidgetDefaults(type), ...settings } });
const menu = (settings = {}) => block("restaurant-menu", "menu", {
  options: { menuTitle: "", showDescriptions: false, showImages: true, menuLayout: "grid", ...settings },
});

function page(blocks, styles) {
  return { schemaVersion: 1, documentId: "doc-prueba", restaurantId, theme: { preset: pageThemePreset, ...(styles && { styles }) }, blocks };
}

const opened = { status: "open", intervals: [
  { opensAt: "13:00", closesAt: "16:00" }, { opensAt: "18:00", closesAt: "01:00", closesNextDay: true },
] };
const closed = { status: "closed" };
const context = {
  restaurantId, slug: "casa-oliva", name: "Casa Oliva", hours: {
    monday: opened, tuesday: closed, wednesday: closed, thursday: closed,
    friday: closed, saturday: closed, sunday: closed,
  },
  location: { address: "Calle Oliva 5", city: "Ciudad de México", state: "CDMX", country: "México" },
  contact: { phone: "55-0101", email: "contacto@example.test", websiteUrl: "https://example.test" },
  availability: [
    { date: "2036-06-10", partySize: 2, times: ["13:00", "13:30"] },
    { date: "2036-06-09", partySize: 2, times: [] },
    { date: "2036-06-08", partySize: 1, times: null },
  ],
  menu: { name: "Carta operativa", categories: [{ name: "Entradas", items: [
    { name: "Ensalada", description: "Con aceite", priceLabel: "MXN 90.00", isAvailable: true,
      image: { url: pageImageResource, alt: "Ensalada verde" } },
    { name: "Sopa", description: "De temporada", priceLabel: "MXN 80.00", isAvailable: false,
      image: { url: "https://example.test/no-autorizada.png", alt: "Imagen remota" } },
  ] }] },
};

const element = (document, restaurantContext = null) =>
  createElement(PageRenderer, { document, restaurantId, context: restaurantContext });
const render = (...args) => renderToStaticMarkup(element(...args));

test("SSR representa todos los bloques de composición, variantes, orden e identidad", () => {
  assert.equal(typeof window, "undefined");
  assert.equal(typeof document, "undefined");
  const html = render(page([
    block("cover", "cover", { children: [chapter("cover-title", 1, "Casa Oliva"), image("cover-img")] }),
    block("section", "intro", { variant: "intro", children: [block("button", "btn", { content: text("Un botón") })] }),
    block("section", "standard", { variant: "standard", children: [
      block("container", "intro-container", { variant: "intro", children: [] }),
      block("container", "container", { variant: "standard", children: [
        block("columns", "two", { count: 2, children: [
          column("two-first", [block("text", "p", { title: "Detalle", content: text("En la columna") })]),
          column("two-second"),
        ] }),
        block("columns", "three", { count: 3, children: [column("a"), column("b"), column("c")] }),
        block("gallery", "gallery", { children: [image("gal-img")] }),
        block("divider", "line"), block("spacer", "space"),
      ] }),
    ] }),
  ]));
  assert.match(html, /<header data-page-block="cover" class="builder-cover"><h1 data-page-block="cover-title">Casa Oliva<\/h1><img/);
  assert.match(html, /<section data-page-block="intro" class="demo-hero"><button[^>]*disabled=""[^>]*>Un botón<\/button>/);
  assert.match(html, /data-page-block="standard" class="builder-section"/);
  assert.match(html, /data-page-block="intro-container" class="demo-container".*data-page-block="container" class="builder-container"/);
  assert.match(html, /data-page-block="two" class="builder-columns builder-columns--2"[^>]*><div[^>]*two-first[^>]*><p data-page-block="p" title="Detalle">En la columna/);
  assert.match(html, /data-page-block="three" class="builder-columns builder-columns--3".*data-page-block="a".*data-page-block="b".*data-page-block="c"/);
  assert.match(html, /data-page-block="gallery" class="builder-gallery"><img data-page-block="gal-img" src="\/images\/restaurant-placeholder\.svg" alt="Ilustración del plato"/);
  assert.match(html, /<hr[^>]*data-page-block="line"[^>]*><div[^>]*data-page-block="space"[^>]*aria-hidden="true"/);
});

test("conserva texto español, espacios, marcas anidadas, saltos y caracteres especiales", () => {
  const html = render(page([block("text", "rich", { content: [
    ...text("¡Hola & adiós!  "), { type: "bold", children: text("Menú<3") },
    { type: "italic", children: [{ type: "underline", children: text("miércoles") }] },
    { type: "break" }, { type: "strike", children: text("Ya no") },
  ] })]));
  assert.match(html, /¡Hola &amp; adiós!  <strong>Menú&lt;3<\/strong><em><u>miércoles<\/u><\/em><br\/><s>Ya no<\/s>/);
});

test("el menú resuelve datos operativos y respeta las cuatro opciones de presentación", () => {
  const html = render(page([menu()]), context);
  assert.match(html, /data-layout="grid"><h2>Carta operativa<\/h2>/);
  assert.match(html, /Entradas.*Ensalada verde.*Ensalada.*MXN 90\.00.*Disponible.*Sopa.*No disponible/);
  assert.doesNotMatch(html, /Con aceite|De temporada|no-autorizada.png/);
  const list = render(page([menu({ menuTitle: "Selección", menuLayout: "list", showDescriptions: true, showImages: false })]), context);
  assert.match(list, /data-layout="list"><h2>Selección<\/h2>.*Con aceite/);
  assert.doesNotMatch(list, /<img/);
  assert.match(render(page([menu()]), { ...context, menu: null }), /<h2>Casa Oliva<\/h2>/);
});

test("los cinco widgets usan opciones, estados operativos y el destino canónico", () => {
  const html = render(page([
    widget("restaurant-hours", { heading: "Esta semana", showClosedDays: false, layout: "compact" }),
    widget("restaurant-location", { heading: "Encuéntranos", showCity: true, showState: false, showCountry: false }),
    widget("restaurant-contact", { heading: "Escríbenos", showPhone: false, showEmail: true, showWebsite: false }),
    widget("restaurant-availability", { heading: "Mesas", layout: "compact" }),
    widget("restaurant-reservation", { heading: "Reserva", description: "Una mesa", buttonText: "Consultar", alignment: "right" }),
  ]), context);
  assert.match(html, /data-layout="compact"><h2>Esta semana<\/h2>.*13:00–16:00 · 18:00–01:00 \(día siguiente\)/);
  assert.doesNotMatch(html, /Martes|Cerrado/);
  assert.match(html, /Encuéntranos.*<address>Calle Oliva 5<\/address>.*Ciudad de México/);
  assert.doesNotMatch(html, /<strong>Estado|<strong>País|>CDMX</);
  assert.match(html, /Escríbenos.*Correo electrónico.*contacto@example.test/);
  assert.doesNotMatch(html, /55-0101|https:\/\/example.test|Sitio web/);
  assert.match(html, /Mesas.*2036-06-10 · 2 personas.*13:00 · 13:30.*Sin horarios disponibles.*2036-06-08 · 1 persona.*Sin datos de disponibilidad.*servicio simulado/);
  assert.match(html, /data-alignment="right"><h2>Reserva<\/h2><p>Una mesa<\/p><a[^>]*href="\/restaurantes\/casa-oliva\/reservar">Consultar/);
  assert.match(render(page([widget("restaurant-hours", { showClosedDays: true })]), context), /Martes.*Cerrado/);
});

test("los widgets tienen estados sin contexto y rechazan identidades incompatibles", () => {
  const document = page([menu(), ...["restaurant-hours", "restaurant-location", "restaurant-contact",
    "restaurant-availability", "restaurant-reservation"].map((type) => widget(type, {}))]);
  const html = render(document);
  for (const message of ["El menú no está disponible", "Sin horarios comerciales", "Sin ubicación pública",
    "Sin canales públicos", "Sin datos de disponibilidad", "Sin destino de reserva"]) assert.ok(html.includes(message));
  assert.doesNotMatch(html, /href=/);
  assert.throws(() => render(document, { ...context, restaurantId: "rest-kumo" }), /context\.restaurantId/);
  assert.throws(() => render({ ...document, restaurantId: "rest-kumo" }, context), /document\.restaurantId/);
});

test("los estilos se acotan por instancia, conservan la cascada y consultan el ancho del documento", () => {
  const document = page([block("text", "texto-1", {
    content: text("Prueba"), styles: { base: { width: "50vw", "margin-top": "-40px", color: "red" },
      tablet: { color: "blue" }, mobile: { color: "green" } },
  })], { base: { "background-color": "white" } });
  const html = renderToStaticMarkup(createElement("div", null,
    createElement("nav", null, "Externo"), element(document), element(document)));
  const instances = [...html.matchAll(/data-page-renderer="([a-zA-Z0-9_-]+)"><style>/g)].map((match) => match[1]);
  assert.equal(new Set(instances).size, 2);
  for (const id of instances) {
    const selector = `[data-page-renderer="${id}"] [data-page-block="texto-1"]`;
    assert.ok(html.includes(`${selector} { width: 50cqw; margin-top: -40px; color: red; }`));
    assert.ok(html.indexOf(`${selector} { color: blue; }`) < html.indexOf(`${selector} { color: green; }`));
    assert.ok(html.includes(`[data-page-renderer="${id}"] > [data-page-root] { background-color: white; }`));
  }
  assert.match(html, /contain: paint;\s+isolation: isolate;\s+overflow: clip/);
  assert.match(html, /@container restaurant-page \(width > 480px\) and \(max-width: 768px\)/);
  assert.match(html, /@container restaurant-page \(max-width: 480px\)/);
  assert.match(html, /@container restaurant-page \(max-width: 375px\)/);
  assert.doesNotMatch(html, /@media/);
});

test("rechaza identidades, selectores, recursos y contenido ejecutable antes de renderizar", () => {
  for (const [invalid, error] of [
    [block("text", "id\"]{}", { content: text("Texto") }), /\.id/],
    [block("text", "t", { content: text("<script>alert(1)</script>") }), /\.value/],
    [block("text", "t", { content: text("a"), styles: { base: { color: "red;} </style>" } } }), /\.color/],
    [block("image", "img", { resource: "https://example.test/img.png", alt: "" }), /\.resource/],
    [block("text", "t", { content: text("a"), onClick: "alert(1)" }), /\.onClick/],
    [{ ...widget("restaurant-reservation", {}), options: { ...getRestaurantWidgetDefaults("restaurant-reservation"), href: "/otro" } }, /\.href/],
  ]) assert.throws(() => render(page([invalid]), context), error);
});

test("valida las reglas persistidas del tema V1 sin inicializar el lienzo", () => {
  const input = {
    formatVersion: 1, editor: "grapesjs", editorVersion: "0.23.9", documentId: "doc-prueba", restaurantId,
    project: {
      assets: [], symbols: [], dataSources: [], styles: structuredClone(demoPresetRules),
      pages: [{ id: "p", frames: [{ id: "frame", component: {
        type: "wrapper", head: { type: "head" }, docEl: { tagName: "html" },
      } }] }],
    },
  };
  assert.deepEqual(validateDemoDraftContent(input, restaurantId).normalized, page([]));
  input.project.styles[0].style.color = "red";
  assert.throws(() => validateDemoDraftContent(input, restaurantId), /regla compartida difiere/);
});
