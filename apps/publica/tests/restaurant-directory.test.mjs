import assert from "node:assert/strict";
import { test } from "node:test";
import "./helpers/page-renderer-loader.mjs";
import { directoryCatalog } from "./fixtures/directory-catalog.mjs";

const { getRestaurantDirectory } = await import("../src/features/discovery/services/get-restaurant-directory.ts");
const { getDirectoryPageDetails, getDirectoryPageWindow, restaurantDirectoryPageSize } =
  await import("../src/features/discovery/utils/directory-pagination.ts");
const { readRestaurantPage, restaurantDirectoryHref } =
  await import("../src/features/discovery/utils/search-params.ts");
const { createMockRestaurantService, mockRestaurantService } =
  await import("../src/features/restaurants/services/mock-restaurant-service.ts");

const service = createMockRestaurantService(directoryCatalog);
const filters = { city: "monterrey", query: "restaurante de prueba", cuisines: ["Mexicana"] };
const listPage = (page) => service.listPage({ ...filters, pagination: { page, pageSize: restaurantDirectoryPageSize } });

test("lee páginas decimales positivas y seguras", () => {
  assert.equal(readRestaurantPage(" 003 "), 3);
  assert.equal(readRestaurantPage("9007199254740991"), Number.MAX_SAFE_INTEGER);
  for (const value of [
    undefined, "", " ", "0", "-2", "+2", "2.5", "1e2", "0xA", ["2", "3"], ["2"],
    "9007199254740992", "9".repeat(400),
  ]) assert.equal(readRestaurantPage(value), 1, JSON.stringify(value));
});

test("construye URL paginada con criterios codificados y omite la página 1", () => {
  const search = { query: "té & café", city: "San Pedro Garza García", cuisines: ["Italiana", "Japonesa"] };
  const paged = new URL(restaurantDirectoryHref(search, 2), "http://localhost");
  assert.equal(paged.pathname, "/restaurantes");
  assert.deepEqual([...paged.searchParams], [
    ["query", search.query], ["city", search.city], ["cuisine", "Italiana"], ["cuisine", "Japonesa"], ["page", "2"],
  ]);
  const first = new URL(restaurantDirectoryHref({ ...search, city: "Monterrey" }), "http://localhost");
  assert.equal(first.searchParams.has("page"), false);
  assert.deepEqual(first.searchParams.getAll("cuisine"), ["Italiana", "Japonesa"]);
  assert.equal(restaurantDirectoryHref({}, -2), "/restaurantes");
  assert.equal(restaurantDirectoryHref({}, Number.MAX_SAFE_INTEGER + 1), "/restaurantes");
});

test("filtra antes de paginar y conserva orden, total e intervalo en primera, intermedia y última página", async () => {
  for (const [page, first, last] of [[1, 1, 12], [2, 13, 24], [3, 25, 25]]) {
    const result = await listPage(page);
    assert.equal(result.page, page);
    assert.equal(result.pageSize, 12);
    assert.equal(result.total, 25);
    assert.deepEqual(result.items.map(({ id }) => id), directoryCatalog.slice(first - 1, last).map(({ id }) => id));
    assert.deepEqual(getDirectoryPageDetails(result), {
      lastPage: 3, outOfRange: false, firstResult: first, lastResult: last,
    });
  }
  const japanese = await service.listPage({ cuisines: ["Japonesa"], pagination: { page: 1, pageSize: 2 } });
  assert.equal(japanese.total, 3);
  assert.deepEqual(japanese.items.map(({ id }) => id), ["test-26", "test-27"]);
});

test("distingue catálogo vacío, búsqueda sin resultados y página fuera de rango", async () => {
  const empty = await getRestaurantDirectory(createMockRestaurantService([]), { query: "texto" });
  assert.equal(empty.catalogEmpty, true);
  assert.deepEqual(empty.cities, []);
  assert.deepEqual(empty.listing, { items: [], total: 0, page: 1, pageSize: 12 });

  const noMatches = await getRestaurantDirectory(service, { query: "ausente" });
  assert.equal(noMatches.catalogEmpty, false);
  assert.deepEqual(noMatches.cities, ["Monterrey", "Saltillo"]);
  assert.deepEqual(noMatches.listing, { items: [], total: 0, page: 1, pageSize: 12 });
  assert.equal(getDirectoryPageDetails(noMatches.listing).outOfRange, false);

  for (const page of [4, Number.MAX_SAFE_INTEGER]) {
    const result = await listPage(page);
    assert.equal(result.total, 25);
    assert.deepEqual(result.items, []);
    assert.deepEqual(getDirectoryPageDetails(result), {
      lastPage: 3, outOfRange: true, firstResult: 0, lastResult: 0,
    });
  }
});

test("el cargador conserva la cocina, reinicia a página 1 al recibir el formulario y deriva ciudades del catálogo completo", async () => {
  const link = await getRestaurantDirectory(service, { page: "2", city: "Monterrey", cuisine: "Mexicana" });
  assert.equal(link.listing.page, 2);
  assert.deepEqual(link.cities, ["Monterrey", "Saltillo"]);
  const form = await getRestaurantDirectory(service, { query: "Restaurante", city: "Saltillo", cuisine: "Mexicana" });
  assert.equal(form.listing.page, 1);
  assert.equal(form.listing.total, 3);
  assert.deepEqual(form.filters, { query: "Restaurante", city: "Saltillo", cuisines: ["Mexicana"] });
  const invalid = await getRestaurantDirectory(service, { page: ["2", "3"] });
  assert.equal(invalid.listing.page, 1);
});

test("acota la ventana de enlaces incluso con muchas páginas", () => {
  assert.deepEqual(getDirectoryPageWindow(1, 1), [1]);
  assert.deepEqual(getDirectoryPageWindow(1, 4), [1, 2, 3, 4]);
  assert.deepEqual(getDirectoryPageWindow(1, 10_000), [1, 2, "gap", 10_000]);
  assert.deepEqual(getDirectoryPageWindow(5000, 10_000), [1, "gap", 4999, 5000, 5001, "gap", 10_000]);
  assert.deepEqual(getDirectoryPageWindow(10_000, 10_000), [1, "gap", 9999, 10_000]);
});

test("mantiene los consumidores de list y propaga fallos en la consulta", async () => {
  const all = await mockRestaurantService.list();
  assert.equal(all.length, 3);
  const paged = { city: "Monterrey", pagination: { page: 2, pageSize: 1 } };
  assert.deepEqual(await mockRestaurantService.list(paged), (await mockRestaurantService.listPage(paged)).items);
  assert.equal((await mockRestaurantService.getBySlug("restaurante-demo")).slug, "casa-oliva");
  await assert.rejects(mockRestaurantService.listPage({ pagination: { page: 1, pageSize: 0 } }), RangeError);
  for (const method of ["list", "listPage"]) {
    const failing = { ...service, [method]: async () => { throw new Error("Servicio no disponible"); } };
    await assert.rejects(getRestaurantDirectory(failing, {}), /Servicio no disponible/);
  }
});
