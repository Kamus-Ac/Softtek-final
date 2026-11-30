import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/page-renderer-loader.mjs";

const { readCustomerProfile, requestProfileUpdate, getReservationContactFromSession } =
  await import("../src/features/account/services/customer-profile.ts");
const { loadCustomerReservations, readReservationTab } = await import("../src/features/account/services/customer-reservations.ts");
const { createMockReservationHistoryService } = await import("../src/features/reservations/services/mock-reservation-history-service.ts");
const { createMockReservationService } = await import("../src/features/reservations/services/mock-reservation-service.ts");
const { mockRestaurantService } = await import("../src/features/restaurants/services/mock-restaurant-service.ts");
const { mockAvailabilityService } = await import("../src/features/availability/services/mock-availability-service.ts");
const { demoReservationHistory } = await import("../src/mocks/reservation-history.ts");
const { demoCustomer } = await import("../src/mocks/auth.ts");
const { readDemoPasswordDigest } = await import("../src/features/auth/services/demo-auth-config.ts");
const { readReservationForm } = await import("../src/features/reservations/utils/reservation-validation.ts");

const now = Date.parse("2026-11-30T12:00:00Z");
const active = { status: "active", session: { kind: "demo", customer: demoCustomer, expiresAt: now + 900000 } };
const history = createMockReservationHistoryService();
const fixture = (reservation, restaurantSnapshot) => ({
  reservation: { ...demoReservationHistory[0].reservation, ...reservation }, restaurantSnapshot,
});
const list = (tab, service = history, restaurants = mockRestaurantService, at = now) =>
  loadCustomerReservations(service, restaurants, demoCustomer.id, tab, at);
const returned = (...entries) => ({ async listForCustomer() { return { status: "ready", entries }; } });
function profileForm(name = "Cliente de prueba", phone) {
  const form = new FormData();
  form.set("fullName", name);
  if (phone !== undefined) form.set("phone", phone);
  return form;
}

test("expone el perfil de la identidad verificada con los campos públicos disponibles", () => {
  assert.deepEqual(readCustomerProfile(active), { status: "available", profile: demoCustomer });
  const updated = { ...active, session: { ...active.session, customer: {
    ...demoCustomer, fullName: "  Cliente ficticio  ", phone: "  +52 555 010 1000 ", password: "irrelevante",
  } } };
  const result = readCustomerProfile(updated);
  assert.deepEqual(result.profile, { ...demoCustomer, fullName: "Cliente ficticio", phone: "+52 555 010 1000" });
  result.profile.fullName = "mutación local";
  assert.equal(updated.session.customer.fullName, "  Cliente ficticio  ");
});

test("rechaza perfiles sin sesión, vencidos o con una identidad no utilizable", () => {
  for (const status of ["absent", "invalid", "unconfigured"]) {
    assert.deepEqual(readCustomerProfile({ status }), { status: "unauthorized" });
    assert.equal(requestProfileUpdate({ status }, profileForm()).status, "unauthorized");
  }
  for (const status of ["expired", "error"]) {
    assert.deepEqual(readCustomerProfile({ status }), { status });
    assert.equal(requestProfileUpdate({ status }, profileForm()).status, status);
  }
  const malformed = { ...active, session: { ...active.session, customer: { ...demoCustomer, id: "" } } };
  assert.deepEqual(readCustomerProfile(malformed), { status: "incompatible" });
});

test("edición valida sólo nombre y teléfono y no admite identidad, correo, archivos ni duplicados", () => {
  const invalid = requestProfileUpdate(active, profileForm(" ", "12-XX"));
  assert.equal(invalid.status, "invalid");
  assert.deepEqual(Object.keys(invalid.errors), ["fullName", "phone"]);
  assert.ok(requestProfileUpdate(active, profileForm("A".repeat(121))).errors.fullName);
  for (const field of ["id", "customerId", "email"]) {
    const form = profileForm();
    form.set(field, "otro@example.test");
    assert.equal(requestProfileUpdate(active, form).status, "invalid");
  }
  for (const field of ["fullName", "phone"]) {
    const form = profileForm("Cliente", "+525550100001");
    form.append(field, "Otro");
    assert.ok(requestProfileUpdate(active, form).errors[field]);
  }
  const file = profileForm();
  file.set("phone", new File(["contacto ficticio"], "contacto.txt"));
  assert.ok(requestProfileUpdate(active, file).errors.phone);
});

test("una edición válida devuelve operación no disponible sin cambiar el perfil", () => {
  for (const phone of [undefined, "", " +52 (555) 010 1000 "]) {
    assert.deepEqual(requestProfileUpdate(active, profileForm("  María-José 山田  ", phone)), { status: "unavailable" });
  }
  assert.deepEqual(readCustomerProfile(active), { status: "available", profile: demoCustomer });
});

test("el historial consulta la identidad esperada y el adaptador filtra a otros clientes e invitados", async () => {
  const foreign = fixture({ id: "other-private", bookedBy: { kind: "customer", customerId: "other-test-only" } });
  const guest = fixture({ id: "guest", bookedBy: { kind: "guest" } });
  const mock = createMockReservationHistoryService([...demoReservationHistory, foreign, guest]);
  let requested;
  const service = { async listForCustomer(owner) { requested = owner; return mock.listForCustomer(owner); } };
  const all = await list("todas", service);
  assert.equal(requested, demoCustomer.id);
  assert.equal(all.status, "ready");
  assert.equal(all.total, 4);
  assert.doesNotMatch(JSON.stringify(all), /other-private|other-test-only|"guest"|bookedBy|@example/);
  assert.equal((await mock.listForCustomer("other-test-only")).entries.length, 1);
  assert.deepEqual(await mock.listForCustomer("ninguno"), { status: "ready", entries: [] });
});

test("una respuesta con propiedad incompatible se rechaza antes de resolver restaurantes", async () => {
  const safe = demoReservationHistory[0];
  const untrusted = [
    fixture({ bookedBy: { kind: "customer", customerId: "otro" } }),
    fixture({ bookedBy: { kind: "guest" } }),
    fixture({ id: "otra", startsAt: "2036-06-12T18:00:00" }),
    safe,
  ];
  const restaurants = { async list() { assert.fail("No se deben resolver restaurantes"); } };
  for (const row of untrusted) {
    assert.deepEqual(await list("todas", returned(safe, row), restaurants), { status: "incompatible" });
  }
});

test("separa próximas e historial y conserva los estados operativos", async () => {
  const pendingPast = fixture({ id: "pending-past", startsAt: "2024-07-13T15:00:00-05:00", status: "pending",
    confirmationReference: undefined });
  const sameTime = fixture({ id: "at-now", startsAt: new Date(now).toISOString() });
  const service = createMockReservationHistoryService([pendingPast, sameTime, ...demoReservationHistory.toReversed()]);
  const upcoming = await list("proximas", service);
  assert.deepEqual(upcoming.entries.map(({ status, restaurantName }) => [status, restaurantName]), [
    ["confirmed", "Casa Oliva"], ["pending", "Raíz Norte"],
  ]);
  const past = await list("historial", service);
  assert.deepEqual(past.entries.map(({ id, status }) => [id, status]), [
    ["demo-history-cancelled", "cancelled"], ["at-now", "confirmed"],
    ["demo-history-earlier", "confirmed"], ["pending-past", "pending"],
  ]);
  assert.deepEqual((await list("todas", service)).entries, [...upcoming.entries, ...past.entries]);
});

test("distingue listas vacías, categorías vacías y errores operativos", async () => {
  assert.deepEqual(await list("todas", returned()), { status: "ready", entries: [], total: 0 });
  assert.deepEqual(await list("proximas", returned(demoReservationHistory[2])), { status: "ready", entries: [], total: 1 });
  for (const service of [{ async listForCustomer() { return { status: "error" }; } },
    { async listForCustomer() { throw new Error("indisponible"); } }]) {
    assert.deepEqual(await list("historial", service), { status: "error" });
  }
});

test("formatea el instante en la zona del restaurante y conserva datos históricos sin una ficha", async () => {
  const crossMidnight = fixture({ id: "cronologico", startsAt: "2036-06-13T05:59:00Z" });
  const { entries } = await list("todas", returned(crossMidnight));
  assert.deepEqual(entries[0].local, { date: "2036-06-12", time: "23:59", timeZone: "America/Mexico_City" });
  assert.equal(entries[0].restaurantSlug, "casa-oliva");
  const archived = fixture({ id: "archived", restaurantId: "sin-catalogo", status: "pending", confirmationReference: undefined },
    { name: "Restaurante ficticio retirado", timeZone: "Pacific/Kiritimati" });
  const unknown = fixture({ id: "unknown", restaurantId: "sin-catalogo" });
  const unavailable = await list("todas", returned(archived, unknown));
  assert.equal(unavailable.entries[0].restaurantName, "Restaurante ficticio retirado");
  assert.deepEqual(unavailable.entries[0].local, { date: "2036-06-13", time: "09:00", timeZone: "Pacific/Kiritimati" });
  assert.equal(unavailable.entries[0].reference, undefined);
  assert.equal(unavailable.entries[0].restaurantSlug, undefined);
  assert.equal(unavailable.entries[1].local, undefined);
});

test("la pestaña acepta sólo las categorías permitidas y el adaptador no muta el fixture", async () => {
  assert.equal(readReservationTab("historial"), "historial");
  assert.equal(readReservationTab("todas"), "todas");
  for (const tab of [undefined, "", ["historial", "todas"], "https://example.test"]) {
    assert.equal(readReservationTab(tab), "proximas");
  }
  const snapshot = structuredClone(demoReservationHistory);
  const result = await history.listForCustomer(demoCustomer.id);
  result.entries[0].reservation.startsAt = "manipulado";
  assert.deepEqual((await history.listForCustomer(demoCustomer.id)).entries, snapshot);
});

test("el contacto precargado omite el ID y una reserva sigue siendo de invitado con correo de la cuenta", async () => {
  assert.equal(getReservationContactFromSession({ status: "absent" }), undefined);
  assert.equal(getReservationContactFromSession({ status: "expired" }), undefined);
  const contact = getReservationContactFromSession(active);
  assert.deepEqual(contact, { fullName: demoCustomer.fullName, email: demoCustomer.email });
  contact.fullName = "Contacto corregido para esta reserva";
  const form = new FormData();
  form.set("fullName", contact.fullName);
  form.set("email", contact.email);
  form.set("customerId", demoCustomer.id);
  form.set("consent", "demo");
  form.set("selection", JSON.stringify({
    restaurantId: "rest-casa-oliva", date: "2036-06-12", partySize: 2, timeZone: "America/Mexico_City",
    slot: { startsAt: "2036-06-12T19:00:00Z" },
  }));
  const parsed = readReservationForm(form);
  assert.equal("customerId" in parsed, false);
  const service = createMockReservationService({ restaurants: mockRestaurantService, availability: mockAvailabilityService, now: () => now });
  const result = await service.create({ ...parsed, restaurantSlug: "casa-oliva" });
  assert.equal(result.status, "confirmed");
  assert.deepEqual(result.reservation.bookedBy, { kind: "guest" });
  assert.equal(readCustomerProfile(active).profile.fullName, demoCustomer.fullName);
  assert.equal((await list("todas")).total, 4);
  assert.equal(readDemoPasswordDigest({ NODE_ENV: "production", PUBLICA_DEMO_AUTH: "1",
    PUBLICA_DEMO_AUTH_PASSWORD_SHA256: "0".repeat(64) }, true), null);
});
