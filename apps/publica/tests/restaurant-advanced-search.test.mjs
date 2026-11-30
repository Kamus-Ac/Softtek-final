import assert from "node:assert/strict";
import { test } from "node:test";
import "./helpers/page-renderer-loader.mjs";
import { directoryCatalog } from "./fixtures/directory-catalog.mjs";

const { readRestaurantSearchParams, readRestaurantSort, removeRestaurantCriterion, restaurantDirectoryHref } =
  await import("../src/features/discovery/utils/search-params.ts");
const { getRestaurantDirectory } = await import("../src/features/discovery/services/get-restaurant-directory.ts");
const { createMockRestaurantService, mockRestaurantService } =
  await import("../src/features/restaurants/services/mock-restaurant-service.ts");

const names = (items) => items.map(({ name }) => name);
const ids = (items) => items.map(({ id }) => id);
const url = (href) => new URL(href, "http://localhost").searchParams;
const reverseCatalog = Object.freeze(directoryCatalog.toReversed());

test("lee los tres órdenes y vuelve al predeterminado ante valores inválidos o repetidos", () => {
  for (const sort of ["default", "name-asc", "name-desc"]) assert.equal(readRestaurantSort(sort), sort);
  for (const sort of [undefined, "", " ", "NAME-ASC", "name-asc ", "rating", "x".repeat(161), ["name-asc", "name-desc"], ["name-desc"]]) {
    assert.equal(readRestaurantSort(sort), "default");
    assert.deepEqual(readRestaurantSearchParams({ sort }), {});
  }
  assert.deepEqual(readRestaurantSearchParams({ sort: "name-asc" }), { sort: "name-asc" });
});

test("normaliza cocinas equivalentes, ignora entradas inválidas y conserva opciones desconocidas", () => {
  const filters = readRestaurantSearchParams({
    query: "  MÁIZ  ", city: " Monterrey ", cuisine: [" Mexicana ", "méxicana", "", "\uFFFD", "Japonesa", "Desconocida"],
    sort: "name-desc", partySize: "5",
  });
  assert.deepEqual(filters, { query: "MÁIZ", city: "Monterrey", cuisines: ["Mexicana", "Japonesa", "Desconocida"], sort: "name-desc" });
  const many = Array.from({ length: 30 }, (_, i) => `Cocina ${i + 1}`);
  assert.deepEqual(readRestaurantSearchParams({ cuisine: ["x".repeat(161), ...many] }).cuisines, many.slice(0, 24));
});

test("combina las cocinas mediante OR y exige que también coincidan texto y ciudad", async () => {
  const multiple = await getRestaurantDirectory(mockRestaurantService, {
    query: "  A  ", city: "MONTERREY", cuisine: ["Mexicana", "Japónesa", "Desconocida"],
  });
  assert.deepEqual(names(multiple.listing.items), ["Raíz Norte", "Kumo"]);
  const text = await getRestaurantDirectory(mockRestaurantService, {
    query: "maíz", city: "Monterrey", cuisine: ["Mexicana", "Japonesa"],
  });
  assert.deepEqual(names(text.listing.items), ["Raíz Norte"]);
  const unknown = await getRestaurantDirectory(mockRestaurantService, {
    city: "Ciudad desconocida", cuisine: ["Japonesa", "Cocina desconocida"],
  });
  assert.equal(unknown.listing.total, 0);
  assert.equal(unknown.catalogEmpty, false);
  assert.deepEqual(unknown.cuisines, ["Italiana", "Japonesa", "Mexicana"]);
});

test("ordena nombres en español y desempata por identificador ascendente en ambas direcciones", async () => {
  const catalog = Object.freeze([
    { ...directoryCatalog[0], id: "c", name: "alamo" },
    { ...directoryCatalog[1], id: "d", name: "Ñandú" },
    { ...directoryCatalog[2], id: "a", name: "Álamo" },
    { ...directoryCatalog[3], id: "e", name: "Nube" },
    { ...directoryCatalog[4], id: "b", name: "Órbita" },
  ]);
  const service = createMockRestaurantService(catalog);
  assert.deepEqual(ids(await service.list({ sort: "name-asc" })), ["a", "c", "e", "d", "b"]);
  assert.deepEqual(ids(await service.list({ sort: "name-desc" })), ["b", "d", "e", "a", "c"]);
  assert.deepEqual(ids(await service.list()), ["c", "d", "a", "e", "b"]);
  assert.deepEqual(ids(await service.list({ sort: "default" })), ids(catalog));
});

test("ordena el conjunto filtrado completo antes de paginar sin mutar el catálogo", async () => {
  const service = createMockRestaurantService(reverseCatalog);
  const filters = { city: "Monterrey", cuisines: ["Mexicana", "Japonesa"] };
  const first = await service.listPage({ ...filters, sort: "name-asc", pagination: { page: 1, pageSize: 12 } });
  const second = await service.listPage({ ...filters, sort: "name-desc", pagination: { page: 2, pageSize: 12 } });
  assert.equal(first.total, 28);
  assert.equal(second.total, 28);
  assert.deepEqual(ids(first.items), ids(directoryCatalog.slice(0, 12)));
  assert.deepEqual(ids(second.items), ids(directoryCatalog.slice(4, 16).toReversed()));
  assert.deepEqual(ids(await service.list()), ids(reverseCatalog));
});

test("las URL conservan el orden al paginar y reinician la página al quitar o cambiar criterios", () => {
  const filters = { query: "té & café", city: "Monterrey", cuisines: ["Mexicana", "Japonesa"], sort: "name-desc" };
  const next = url(restaurantDirectoryHref(filters, 2));
  assert.deepEqual([...next], [
    ["query", "té & café"], ["city", "Monterrey"], ["cuisine", "Mexicana"], ["cuisine", "Japonesa"],
    ["sort", "name-desc"], ["page", "2"],
  ]);
  const withoutCuisine = url(restaurantDirectoryHref(removeRestaurantCriterion(filters, { type: "cuisine", value: "JAPÓNESA" })));
  assert.deepEqual([...withoutCuisine], [...next].filter(([key, value]) => key !== "page" && value !== "Japonesa"));
  for (const type of ["query", "city"]) {
    const changed = url(restaurantDirectoryHref(removeRestaurantCriterion(filters, { type })));
    assert.deepEqual([...changed], [...next].filter(([key]) => key !== type && key !== "page"));
  }
  assert.deepEqual([...url(restaurantDirectoryHref({ sort: filters.sort }))], [["sort", "name-desc"]]);
  assert.equal(restaurantDirectoryHref({ sort: "default", cuisines: [] }), "/restaurantes");
  assert.equal(url(restaurantDirectoryHref({ ...filters, sort: "name-asc" })).has("page"), false);
});
