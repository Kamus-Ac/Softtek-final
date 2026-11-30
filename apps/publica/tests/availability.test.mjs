import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/page-renderer-loader.mjs";

const { formatLocalDate, getLocalDateFormatter, parseCalendarDate, parseSlotInstant } =
  await import("../src/features/availability/utils/availability-date.ts");
const { readAvailabilitySearch } = await import("../src/features/availability/utils/availability-params.ts");
const { selectAvailabilitySlot } = await import("../src/features/availability/utils/availability-selection.ts");
const { queryAvailability } = await import("../src/features/availability/services/query-availability.ts");
const { mockAvailabilityService } = await import("../src/features/availability/services/mock-availability-service.ts");
const { mockRestaurantService } = await import("../src/features/restaurants/services/mock-restaurant-service.ts");
const { mockAvailability } = await import("../src/mocks/availability.ts");

const mexico = "America/Mexico_City";
const now = Date.parse("2036-06-10T00:30:00Z");
const today = "2036-06-09";
const date = "2036-06-12";
const search = (params) => readAvailabilitySearch(params, today);
const query = { restaurantId: "rest-casa-oliva", date, partySize: 2 };
const serviceFor = (result) => ({ async getAvailability() { return result; } });
const resultFor = (slots) => ({ query, timeZone: mexico, slots });

test("valida el calendario gregoriano y los años bisiestos", () => {
  for (const value of ["2000-02-29", "2028-02-29", "2036-06-12", "0001-01-01", "9999-12-31"]) {
    assert.equal(parseCalendarDate(value).toISOString(), value + "T00:00:00.000Z");
  }
  for (const value of ["", "0000-01-01", "2036-6-12", "2036-06-31", "1900-02-29", "2037-02-29", "2036-06-12\n"]) {
    assert.equal(parseCalendarDate(value), null, value);
  }
});

test("la fecha inicial usa el día local aunque difiera del día UTC", () => {
  assert.equal(formatLocalDate(now, getLocalDateFormatter(mexico)), today);
  assert.equal(formatLocalDate(now, getLocalDateFormatter("UTC")), "2036-06-10");
  assert.equal(formatLocalDate(Date.parse("2036-06-09T18:00:00Z"), getLocalDateFormatter("Pacific/Kiritimati")), "2036-06-10");
  for (const zone of [undefined, "", "America/Falsa", "+01:00"]) assert.equal(getLocalDateFormatter(zone), null);
});

test("la consulta inicial y los parámetros desconocidos no ejecutan una búsqueda", () => {
  assert.deepEqual(search({}), { status: "initial", fields: { date: today, partySize: "2" }, errors: {} });
  assert.equal(search({ restaurantId: "rest-kumo", slot: "09:00" }).status, "initial");
  assert.deepEqual(search({ date, partySize: "2", restaurantId: "rest-kumo" }).criteria, { date, partySize: 2 });
});

test("permite hoy y el futuro y distingue fechas pasadas, repetidas, inexistentes y ausentes", () => {
  assert.equal(search({ date: today, partySize: "2" }).status, "valid");
  assert.equal(search({ date: "2040-02-29", partySize: "2" }).status, "valid");
  const past = search({ date: "2036-06-08", partySize: "2" });
  assert.equal(past.status, "invalid");
  assert.match(past.errors.date, /hoy o una fecha futura/);
  assert.equal(past.fields.date, "2036-06-08");
  for (const value of [undefined, "", "2036-06-31", [date, date], "2036-6-12"]) {
    const invalid = search({ date: value, partySize: "2" });
    assert.equal(invalid.status, "invalid");
    assert.match(invalid.errors.date, /fecha válida/);
    assert.deepEqual(invalid.fields, { date: "", partySize: "2" });
  }
});

test("sólo acepta un número decimal entero, positivo y seguro de personas", () => {
  for (const count of ["1", "42", String(Number.MAX_SAFE_INTEGER)]) {
    assert.equal(search({ date, partySize: count }).criteria.partySize, Number(count));
  }
  for (const count of [undefined, "", "0", "-2", "2.5", "2.0", "02", " 2 ", "1e2", "+2", "0x2", "2\n",
    ["2", "3"], "9007199254740992"]) {
    const invalid = search({ date, partySize: count });
    assert.equal(invalid.status, "invalid");
    assert.match(invalid.errors.partySize, /entero positivo/);
  }
});

test("consulta la identidad operativa y conserva aislamiento, orden y escenarios vacíos", async () => {
  const expected = [
    ["casa-oliva", ["13:00", "14:30", "17:00"]],
    ["raiz-norte", ["12:30", "15:00"]],
    ["kumo", ["17:30"]],
    ["restaurante-demo", ["13:00", "14:30", "17:00"]],
  ];
  const seen = [];
  const observedService = { async getAvailability(input) {
    seen.push(input);
    return mockAvailabilityService.getAvailability(input);
  } };
  for (const [slug, labels] of expected) {
    const restaurant = await mockRestaurantService.getBySlug(slug);
    const criteria = search({ date, partySize: "2", restaurantId: "otro" }).criteria;
    const input = { ...criteria, restaurantId: restaurant.id };
    const response = await queryAvailability(observedService, input, restaurant.timeZone, now);
    assert.deepEqual(seen.at(-1), input);
    assert.equal(response.status, "ready");
    assert.deepEqual(response.options.slots.map(({ label }) => label), labels);
  }
  for (const input of [{ ...query, partySize: 7 }, { ...query, date: "2036-06-09" }]) {
    const empty = await queryAvailability(observedService, input, mexico, now);
    assert.equal(empty.status, "ready");
    assert.deepEqual(empty.options.slots, []);
  }
});

test("distingue un fallo de servicio de una respuesta incompatible", async () => {
  const cause = new Error("Fallo simulado");
  assert.deepEqual(await queryAvailability({ async getAvailability() { throw cause; } }, query, mexico, now),
    { status: "error", cause });
  const at = "2036-06-12T19:00:00Z";
  for (const response of [
    null, {}, { ...resultFor([]), slots: null },
    { ...resultFor([]), query: { ...query, restaurantId: "otro" } },
    { ...resultFor([]), query: { ...query, date: today } },
    { ...resultFor([]), query: { ...query, partySize: 3 } },
    { ...resultFor([]), timeZone: "America/Cancun" },
    resultFor([{ startsAt: "2036-06-12T19:00:00" }]), resultFor([{ startsAt: "2036-06-14T19:00:00Z" }]),
    resultFor([{ startsAt: at }, { startsAt: at }]), resultFor([{ startsAt: at, id: "" }]),
  ]) {
    assert.deepEqual(await queryAvailability(serviceFor(response), query, mexico, now), { status: "incompatible" });
  }
});

test("los instantes requieren offset y componentes válidos", () => {
  assert.equal(parseSlotInstant("2036-06-12T13:00:03.9-06:00"), Date.parse("2036-06-12T19:00:03.900Z"));
  for (const value of ["2036-02-30T19:00:00Z", "2036-06-12T24:00:00Z", "2036-06-12T13:00:00+25:00", "2036-06-12T19:00:00Z\n"]) {
    assert.equal(parseSlotInstant(value), null);
  }
});

test("filtra instantes pasados y marca los horarios devueltos después de medianoche local", async () => {
  const currentQuery = { ...query, date: today };
  const clocks = [
    { startsAt: "2036-06-10T06:30:00Z", id: "medianoche" },
    { startsAt: "2036-06-10T00:00:00Z" },
    { startsAt: "2036-06-10T00:30:00Z" },
    { startsAt: "2036-06-09T19:00:00-06:00" },
  ];
  const service = serviceFor({ query: currentQuery, timeZone: mexico, slots: clocks });
  const { options } = await queryAvailability(service, currentQuery, mexico, now);
  assert.deepEqual(options.slots.map(({ label }) => label), ["19:00", "00:30 (día siguiente)"]);
  assert.equal(options.slots[1].localDate, "2036-06-10");
  assert.equal(options.slots[0].startsAt, "2036-06-09T19:00:00-06:00");
  assert.equal(clocks[0].id, "medianoche");
});

test("distingue horas repetidas al cambiar el offset y valida la selección vigente", async () => {
  const timeZone = "America/New_York";
  const repeated = { ...query, date: "2025-11-02" };
  const early = { id: "primero", startsAt: "2025-11-02T01:30:00-04:00" };
  const late = { startsAt: "2025-11-02T01:30:00-05:00" };
  const response = { query: repeated, timeZone, slots: [late, early] };
  const { options } = await queryAvailability(serviceFor(response), repeated, timeZone, Date.parse("2025-11-01T00:00:00Z"));
  const [first, second] = options.slots;
  assert.notEqual(first.key, second.key);
  assert.match(first.label, /01:30.*-4/);
  assert.match(second.label, /01:30.*-5/);
  assert.deepEqual(selectAvailabilitySlot(options, first.key), { ...repeated, timeZone, slot: early });
  assert.deepEqual(selectAvailabilitySlot(options, second.key), { ...repeated, timeZone, slot: late });
  assert.equal(selectAvailabilitySlot(options, "01:30"), null);
  assert.equal(selectAvailabilitySlot({ ...options, slots: [second] }, first.key), null);
});

test("consultar o modificar la proyección no altera el servicio ni sus fixtures", async () => {
  const baseline = structuredClone(mockAvailability);
  const serviceResult = await mockAvailabilityService.getAvailability(query);
  const projected = await queryAvailability(serviceFor(serviceResult), query, mexico, now);
  projected.options.slots[0].startsAt = "alterado";
  projected.options.query.date = "alterada";
  assert.deepEqual(await mockAvailabilityService.getAvailability(query), serviceResult);
  assert.deepEqual(mockAvailability, baseline);
});
