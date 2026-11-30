import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./helpers/page-renderer-loader.mjs";

const nextComponents = new Map(["next/image", "next/link"].map((specifier) => {
  const moduleUrl = import.meta.resolve(specifier + ".js");
  const bridge = `import component from ${JSON.stringify(moduleUrl)}; export default component.default ?? component;`;
  return [specifier, "data:text/javascript," + encodeURIComponent(bridge)];
}));
registerHooks({
  resolve(specifier, context, nextResolve) {
    const bridge = nextComponents.get(specifier);
    if (bridge) return { url: bridge, shortCircuit: true };
    assert.ok(!/page-draft|workspace|local-storage/.test(specifier), `Dependencia del editor: ${specifier}`);
    if (specifier.startsWith("@/")) {
      const tsx = new URL(`../src/${specifier.slice(2)}.tsx`, import.meta.url);
      if (existsSync(tsx)) return nextResolve(tsx.href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { mockPublishedPageService } = await import("../src/features/page-builder/services/mock-published-page-service.ts");
const { resolvePublishedPage } = await import("../src/features/page-builder/services/published-page-service.ts");
const { PublicRestaurantProfile } = await import("../src/features/restaurants/components/PublicRestaurantProfile.tsx");
const { mockRestaurantService } = await import("../src/features/restaurants/services/mock-restaurant-service.ts");
const { getRestaurantMetadata } = await import("../src/features/restaurants/utils/restaurant-metadata.ts");
const { formatMenuPrice } = await import("../src/features/restaurants/utils/restaurant-display.ts");
const restaurants = mockRestaurantService;
const published = mockPublishedPageService;
const resolve = (id) => resolvePublishedPage(published, id);
const serviceReturning = (value) => ({ getByRestaurantId: async () => value });
const render = (restaurant, publication, menu = restaurant.menu ?? null) =>
  renderToStaticMarkup(createElement(PublicRestaurantProfile, { restaurant, menu, publication }));

test("la publicación simulada se resuelve por el ID operativo y cada lectura entrega una copia", async () => {
  const casa = await restaurants.getBySlug("casa-oliva");
  const first = await resolve(casa.id);
  assert.equal(first.status, "published");
  assert.equal(first.publication.revision, 1);
  assert.equal(first.publication.document.restaurantId, casa.id);
  first.publication.document.blocks.length = 0;
  assert.ok((await resolve(casa.id)).publication.document.blocks.length > 0);
  for (const id of ["rest-raiz-norte", "rest-kumo", "casa-oliva", "demo-restaurant"]) {
    assert.deepEqual(await resolve(id), { status: "absent" });
  }
  assert.equal(await restaurants.getBySlug("no-existe"), null);
});

test("versiones, contenido y propietarios inválidos usan la ficha estándar del restaurante resuelto", async () => {
  const casa = await published.getByRestaurantId("rest-casa-oliva");
  const kumo = await restaurants.getBySlug("kumo");
  const accessor = { revision: 1, get document() { assert.fail("El adaptador no debe entregar getters"); } };
  for (const [record, owner, errorPath] of [
    [casa, kumo.id, "document.restaurantId"],
    [accessor, casa.document.restaurantId, "publication.document"],
    [{ ...casa, revision: 0 }, casa.document.restaurantId, "publication.revision"],
    [{ ...casa, editable: {} }, casa.document.restaurantId, "publication.editable"],
    [{ ...casa, document: { ...casa.document, schemaVersion: 2 } }, casa.document.restaurantId, "document.schemaVersion"],
    [{ ...casa, document: { ...casa.document, blocks: [{ id: "html", type: "html", content: "<script>" }] } },
      casa.document.restaurantId, "document.blocks[0].type"],
  ]) {
    const restaurant = owner === kumo.id ? kumo : await restaurants.getBySlug("casa-oliva");
    const result = await resolvePublishedPage(serviceReturning(record), owner);
    assert.equal(result.status, "invalid");
    assert.equal(result.error.path, errorPath);
    const html = render(restaurant, result);
    assert.match(html, new RegExp(`<h1[^>]*>${restaurant.name}</h1>`));
    assert.doesNotMatch(html, /data-page-root|Pasta fresca y recetas de sobremesa|<script>/);
  }
});

test("los errores del adaptador de publicación se propagan", async () => {
  const failure = new Error("Servicio temporalmente inalcanzable");
  await assert.rejects(resolvePublishedPage({
    async getByRestaurantId() { throw failure; },
  }, "rest-casa-oliva"), (error) => error === failure);
});

test("Casa Oliva y su alias renderizan la publicación con datos operativos y reserva canónica", async () => {
  const casa = await restaurants.getBySlug("restaurante-demo");
  assert.equal(casa.slug, "casa-oliva");
  const html = render(casa, await resolve(casa.id));
  assert.match(html, /<main><div data-page-renderer[^>]*>/);
  assert.match(html, /data-page-root="" aria-label="Página personalizada"/);
  assert.match(html, /<h1[^>]*>Casa Oliva<\/h1>/);
  assert.match(html, /Pasta fresca y recetas de sobremesa/);
  assert.match(html, /Menú de Casa Oliva.*Panna cotta de vainilla.*No disponible/);
  assert.match(html, /13:00–16:00 · 18:30–22:30/);
  assert.match(html, /Paseo de la Oliva Imaginaria/);
  assert.match(html, /casa-oliva@example\.com/);
  assert.match(html, /href="\/restaurantes\/casa-oliva\/reservar"/);
  assert.doesNotMatch(html, /restaurante-demo\/reservar|iframe|editable|localStorage|grapesjs|casa-oliva-demo-publica/);
});

test("la ficha estándar presenta menú, importes, horarios y contacto operativos", async () => {
  const kumo = await restaurants.getBySlug("kumo");
  const html = render(kumo, await resolve(kumo.id));
  assert.match(html, /<h1[^>]*>Kumo<\/h1>/);
  assert.match(html, /Japonesa/);
  assert.match(html, /Monterrey, Nuevo León, México/);
  assert.match(html, /Ilustración genérica de un plato para la demostración/);
  assert.match(html, /Menú de Kumo.*Ramen de miso.*Caldo de miso.*MXN\s*285\.00/);
  assert.match(html, /Donburi de salmón.*No disponible/);
  assert.match(html, /Miércoles<\/dt><dd>Cerrado<\/dd>/);
  assert.match(html, /17:30–00:30 \(día siguiente\)/);
  assert.match(html, /Pasaje de la Nube Imaginaria.*kumo@example\.com/);
  assert.match(html, /href="\/restaurantes\/kumo\/reservar"/);
  assert.doesNotMatch(html, /data-page-root|localStorage|grapesjs/);
});

test("la ficha estándar admite datos opcionales ausentes, menú vacío y categorías vacías", async () => {
  const detail = await restaurants.getBySlug("raiz-norte");
  const { menu } = detail;
  const raiz = { ...detail, coverImage: undefined, contact: undefined, description: undefined,
    openingHours: undefined, menu: undefined };
  const resolution = await resolve(raiz.id);
  const html = render(raiz, resolution);
  assert.match(html, /<h2[^>]*>Menú<\/h2>.*Sin platillos publicados/);
  assert.match(html, /Sin horarios comerciales publicados/);
  assert.doesNotMatch(html, /Galería|Contacto|<img|undefined/);
  assert.match(render(raiz, resolution, { ...menu, categories: [] }), /Menú de Raíz Norte.*Sin platillos publicados/);
  assert.match(render(raiz, resolution, { ...menu, categories: [{ ...menu.categories[0], items: [] }] }),
    /Para compartir.*Sin platillos publicados/);
});

test("la ficha respeta el orden explícito y conserva sólo imágenes locales autorizadas", async () => {
  const raiz = await restaurants.getBySlug("raiz-norte");
  const foreign = { url: "https://example.invalid/remote.png", alt: "Recurso externo" };
  const local = { url: "/images/restaurant-placeholder.svg", alt: "Foto de prueba" };
  const categories = raiz.menu.categories.toReversed();
  categories[2].items = categories[2].items.toReversed();
  categories[2].items[1].images = [foreign, local];
  const html = render({
    ...raiz, coverImage: foreign, gallery: [foreign, local],
    contact: { phone: "+52 0000", email: "raiz@example.com", websiteUrl: "javascript:alert(1)" },
  }, await resolve(raiz.id), { ...raiz.menu, categories });
  assert.match(html, /Para compartir.*Esquites de maíz tatemado.*Tostada de betabel.*Platos principales.*Postres/);
  assert.equal((html.match(/alt="Foto de prueba"/g) ?? []).length, 2);
  assert.match(html, /Teléfono.*\+52 0000.*Correo electrónico.*raiz@example\.com.*Sitio web.*javascript:alert/);
  assert.doesNotMatch(html, /Recurso externo|example\.invalid|href="javascript:|src="javascript:/);
  assert.match(formatMenuPrice({ currency: "KWD", amountMinor: Number.MAX_SAFE_INTEGER }), /9,007,199,254,740\.991/);
  assert.match(formatMenuPrice({ currency: "JPY", amountMinor: 501 }), /JPY\s*501$/);
});

test("los metadatos usan el slug canónico y sólo resuelven un origen y una imagen admitidos", async () => {
  const restaurant = await restaurants.getBySlug("restaurante-demo");
  const local = getRestaurantMetadata(restaurant, "restaurante-demo");
  assert.equal(local.title, "Casa Oliva | Plataforma de restaurantes");
  assert.equal(local.description, restaurant.description);
  assert.deepEqual(local.robots, { index: false, follow: true });
  assert.equal(local.alternates, undefined);
  assert.equal(local.openGraph.images, undefined);
  const configured = getRestaurantMetadata(restaurant, "restaurante-demo", "https://restaurant.example");
  assert.equal(configured.alternates.canonical.href, "https://restaurant.example/restaurantes/casa-oliva");
  assert.equal(configured.openGraph.images[0].url.href, "https://restaurant.example/images/restaurant-placeholder.svg");
  const missing = getRestaurantMetadata({ ...restaurant, description: undefined, coverImage: { url: "//example.invalid/image.svg" } },
    restaurant.slug, "https://restaurant.example");
  assert.match(missing.description, /Consulta la ficha de Casa Oliva en San Pedro Garza García/);
  assert.equal(missing.robots, undefined);
  assert.equal(missing.openGraph.images, undefined);
  assert.equal(getRestaurantMetadata(restaurant, restaurant.slug, "https://restaurant.example/subpath").alternates, undefined);
});
