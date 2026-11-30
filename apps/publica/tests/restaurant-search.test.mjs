import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    const path = context.parentURL?.endsWith(".ts") && specifier.startsWith(".") && !extname(specifier)
      ? specifier + ".ts" : specifier;
    return nextResolve(path, context);
  },
});

const { readRestaurantSearchParams, restaurantDirectoryHref, maxRestaurantSearchLength } =
  await import("../src/features/discovery/utils/search-params.ts");
const { getCatalogSearchOptions } = await import("../src/features/discovery/utils/catalog-search-options.ts");
const { mockRestaurantService } = await import("../src/features/restaurants/services/mock-restaurant-service.ts");

test("construye enlaces del directorio con valores codificados y parámetros de cocina repetibles", () => {
  const href = restaurantDirectoryHref({
    query: "  Raíz   & té + 100%  ", city: " San Pedro Garza García ", cuisines: ["Méxicana", " Japonesa "],
  });
  const url = new URL(href, "http://localhost");
  assert.equal(url.pathname, "/restaurantes");
  assert.equal(url.searchParams.get("query"), "Raíz & té + 100%");
  assert.equal(url.searchParams.get("city"), "San Pedro Garza García");
  assert.deepEqual(url.searchParams.getAll("cuisine"), ["Méxicana", "Japonesa"]);
  assert.equal(restaurantDirectoryHref({ query: "  ", city: "", cuisines: [] }), "/restaurantes");
});

test("lee parámetros de Next.js y normaliza blancos conservando signos y acentos", () => {
  assert.deepEqual(readRestaurantSearchParams({
    query: "  té\tverde! ", city: " San Pedro   Garza García ",
    cuisine: [" Japonesa  ", "japonesa", "Italiana", " Italíana ", ""],
  }), { query: "té verde!", city: "San Pedro Garza García", cuisines: ["Japonesa", "Italiana"] });
  assert.deepEqual(readRestaurantSearchParams({ cuisine: "Mexicana" }), { cuisines: ["Mexicana"] });
});

test("omite valores vacíos, repetidos en campos singulares, malformados y fuera de la fase", () => {
  assert.deepEqual(readRestaurantSearchParams({
    query: ["Casa Oliva", "Kumo"], city: ["Monterrey"], cuisine: ["", "Ta\u0000cos", "\uFFFD"],
    page: "3", partySize: "4", date: "2026-11-29",
  }), {});
  assert.deepEqual(readRestaurantSearchParams({ query: "   ", city: "", cuisine: [] }), {});
  assert.deepEqual(readRestaurantSearchParams({
    query: "x".repeat(maxRestaurantSearchLength + 1), cuisine: ["   ", " Mexicana "],
  }), { cuisines: ["Mexicana"] });
  assert.equal(readRestaurantSearchParams({ query: "x".repeat(maxRestaurantSearchLength) }).query.length, maxRestaurantSearchLength);
});

test("extrae ciudades y cocinas únicas del catálogo de servicio y cubre catálogo vacío", async () => {
  const restaurants = await mockRestaurantService.list();
  assert.deepEqual(getCatalogSearchOptions(restaurants), {
    cities: ["Monterrey", "San Pedro Garza García"],
    cuisines: ["Italiana", "Japonesa", "Mexicana"],
  });
  assert.deepEqual(getCatalogSearchOptions([]), { cities: [], cuisines: [] });
  const [casaOliva] = restaurants;
  assert.equal(casaOliva.description, (await mockRestaurantService.getBySlug(casaOliva.slug)).description);
  assert.deepEqual(getCatalogSearchOptions([
    casaOliva, { ...casaOliva, location: { ...casaOliva.location, city: "san pedro garza garcia" }, cuisines: ["ITALIANA", " "] },
    { ...casaOliva, location: { ...casaOliva.location, city: " " }, cuisines: [] },
  ]), { cities: ["San Pedro Garza García"], cuisines: ["Italiana"] });
});

test("pasa los criterios al servicio y conserva su semántica con acentos, ciudades y cocinas", async () => {
  const slugs = async (params) => (await mockRestaurantService.list(readRestaurantSearchParams(params))).map(({ slug }) => slug);
  assert.deepEqual(await slugs({ query: "  raIZ   norte  " }), ["raiz-norte"]);
  assert.deepEqual(await slugs({ query: "MÁIZ    TATEMADO" }), ["raiz-norte"]);
  assert.deepEqual(await slugs({ city: "SAN PEDRO GARZA GARCIA" }), ["casa-oliva"]);
  assert.deepEqual(await slugs({ city: "Monterrey", cuisine: ["Mexicana", "Japonesa"] }), ["raiz-norte", "kumo"]);
  assert.deepEqual(await slugs({ query: "té verde", city: "Monterrey", cuisine: "Japonesa" }), ["kumo"]);
  assert.deepEqual(await slugs({ query: "Casa Oliva", city: "Monterrey" }), []);
  assert.deepEqual(await slugs({ cuisine: "No incluida en el catálogo" }), []);
  assert.deepEqual(await slugs({ query: "", city: "" }), ["casa-oliva", "raiz-norte", "kumo"]);
});
