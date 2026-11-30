import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import "./helpers/page-renderer-loader.mjs";

const { validateReservationContact, readReservationSelection, readReservationForm, contactLimits } =
  await import("../src/features/reservations/utils/reservation-validation.ts");
const { createMockReservationService } = await import("../src/features/reservations/services/mock-reservation-service.ts");
const { createDemoReceiptCodec, demoReceiptMaxAge } = await import("../src/features/reservations/utils/demo-receipt.ts");
const { mockRestaurantService } = await import("../src/features/restaurants/services/mock-restaurant-service.ts");
const { mockAvailabilityService } = await import("../src/features/availability/services/mock-availability-service.ts");

const fixedNow = Date.parse("2036-06-10T18:00:00Z");
const id = "939f199f-6595-45a9-b489-16e340899b37";
const reference = "DEMO-939F199F659545A9B48916E340899B37";
const startsAt = "2036-06-10T19:00:00Z";
const contact = { fullName: "Prueba de Invitado", email: "invitado@example.test", phone: "+52 (555) 010 0000" };
const selection = { restaurantId: "rest-casa-oliva", date: "2036-06-10",
  partySize: 2, timeZone: "America/Mexico_City", slot: { startsAt } };
const request = { restaurantSlug: "casa-oliva", selection, contact };
const buildService = (options = {}) => createMockReservationService({
  restaurants: mockRestaurantService, availability: mockAvailabilityService,
  now: () => fixedNow, newId: () => id, ...options,
});
const receipt = { status: "confirmed", reference, restaurantName: "Casa Oliva", date: selection.date,
  localDate: selection.date, partySize: selection.partySize, timeZone: selection.timeZone, startsAt, label: "13:00" };
const secret = Buffer.alloc(32, 42);

function formData() {
  const form = new FormData();
  form.set("selection", JSON.stringify(selection));
  for (const [name, value] of Object.entries(contact)) form.set(name, value);
  form.set("consent", "demo");
  return form;
}

test("valida contacto obligatorio y teléfono opcional sin restringir nombres personales", () => {
  assert.deepEqual(validateReservationContact({
    fullName: "  María-José O’Neill 山田  ", email: "  invitado+prueba@example.test  ",
  }), { contact: { fullName: "María-José O’Neill 山田", email: "invitado+prueba@example.test" } });
  assert.deepEqual(validateReservationContact({ ...contact, phone: " " }).contact,
    { fullName: contact.fullName, email: contact.email });
  assert.deepEqual(validateReservationContact(contact).contact, contact);
  const errors = validateReservationContact({ fullName: " ", email: "texto@", phone: "+52-ABC" }).errors;
  assert.deepEqual(Object.keys(errors), ["fullName", "email", "phone"]);
});

test("aplica los límites de longitud, los caracteres de control y el rango de dígitos", () => {
  const fullName = "A".repeat(contactLimits.fullName);
  assert.ok(validateReservationContact({ ...contact, fullName }).contact);
  assert.ok(validateReservationContact({ ...contact, fullName: fullName + "A" }).errors.fullName);
  assert.ok(validateReservationContact({ ...contact, fullName: "Prueba\u0000Nombre" }).errors.fullName);
  assert.ok(validateReservationContact({ ...contact, email: "a".repeat(255) + "@example.test" }).errors.email);
  for (const email of ["ejemplo..nombre@example.test", "invitado@example..test", "invitado@-example.test"]) {
    assert.ok(validateReservationContact({ ...contact, email }).errors.email);
  }
  for (const phone of ["123456", "1234567890123456", "+52" + " ".repeat(32) + "1234567", {}, null]) {
    assert.ok(validateReservationContact({ ...contact, phone }).errors.phone);
  }
});

test("el formulario de acción rechaza selección ausente, campos duplicados, archivos y falta de consentimiento", () => {
  assert.deepEqual(readReservationForm(formData()), { contact, selection });
  const modes = [
    (form) => form.delete("selection"),
    (form) => form.append("email", "otro@example.test"),
    (form) => form.set("phone", new File(["test"], "test.txt")),
    (form) => form.set("selection", "[]"),
    (form) => form.set("consent", "otro"),
    (form) => form.set("fullName", ""),
  ];
  for (const tamper of modes) {
    const form = formData();
    tamper(form);
    assert.equal(readReservationForm(form), null);
  }
  const form = formData();
  form.delete("phone");
  assert.equal(readReservationForm(form).contact.phone, undefined);
});

test("la selección requiere una fecha local, grupo seguro, zona IANA e instante con desplazamiento", () => {
  assert.deepEqual(readReservationSelection(selection), selection);
  for (const changes of [
    { restaurantId: "" }, { date: "2036-02-30" }, { partySize: "2" }, { partySize: -1 }, { partySize: 2 ** 53 },
    { timeZone: "+01:00" }, { slot: { startsAt: "13:00" } }, { slot: { startsAt, id: "" } },
  ]) assert.equal(readReservationSelection({ ...selection, ...changes }), null);
});

test("revalida el ID operativo y los criterios antes de confirmar como invitado", async () => {
  const calls = [];
  const service = buildService({
    availability: { async getAvailability(query) {
      calls.push(query);
      return mockAvailabilityService.getAvailability(query);
    } },
  });
  const result = await service.create({ ...request, restaurantSlug: "restaurante-demo" });
  assert.equal(result.status, "confirmed");
  assert.deepEqual(calls, [{ restaurantId: "rest-casa-oliva", date: selection.date, partySize: 2 }]);
  assert.equal(result.restaurantName, "Casa Oliva");
  assert.equal(result.date, selection.date);
  assert.equal(result.timeZone, selection.timeZone);
  assert.equal(result.option.label, "13:00");
  assert.deepEqual(result.reservation, { id, restaurantId: selection.restaurantId, startsAt, partySize: 2,
    bookedBy: { kind: "guest" }, status: "confirmed", confirmationReference: reference });
  assert.doesNotMatch(JSON.stringify(result), /example\.test|Prueba de Invitado/);
});

test("el servicio rechaza identidad y zona incompatibles, contacto inválido y fecha pasada sin consultar horarios", async () => {
  const service = buildService({ availability: { async getAvailability() { assert.fail("Consulta inesperada"); } } });
  for (const input of [
    { ...request, restaurantSlug: "kumo" },
    { ...request, restaurantSlug: "no-existe" },
    { ...request, contact: { ...contact, email: "invalido" } },
    { ...request, selection: { ...selection, timeZone: "UTC" } },
    { ...request, selection: { ...selection, date: "2036-06-09" } },
    { ...request, selection: { ...selection, partySize: 0 } },
  ]) assert.deepEqual(await service.create(input), { status: "invalid" });
});

test("devuelve horario no disponible si venció, desapareció o cambió de identidad", async () => {
  assert.deepEqual(await buildService({ now: () => Date.parse(startsAt) }).create(request), { status: "unavailable" });
  assert.deepEqual(await buildService().create({ ...request,
    selection: { ...selection, slot: { startsAt, id: "otro" } } }), { status: "unavailable" });
  let available = true;
  const service = buildService({ availability: { async getAvailability(query) {
    return { query, timeZone: selection.timeZone, slots: available ? [{ startsAt, id: "identidad" }] : [] };
  } } });
  const known = { ...request, selection: { ...selection, slot: { startsAt, id: "identidad" } } };
  assert.equal((await service.create(known)).status, "confirmed");
  available = false;
  assert.deepEqual(await service.create(known), { status: "unavailable" });
});

test("comprueba el reloj otra vez tras consultar disponibilidad y distingue errores operativos", async () => {
  let time = fixedNow;
  const delayed = buildService({ now: () => time, availability: { async getAvailability(query) {
    time = Date.parse(startsAt);
    return mockAvailabilityService.getAvailability(query);
  } } });
  assert.deepEqual(await delayed.create(request), { status: "unavailable" });
  for (const availability of [
    { async getAvailability() { throw new Error("error interno"); } },
    { async getAvailability() { return null; } },
  ]) assert.deepEqual(await buildService({ availability }).create(request), { status: "error" });
});

test("cada solicitud independiente genera otra referencia de demostración", async () => {
  let next = 0;
  const service = buildService({ newId: () => (++next).toString(16).padStart(32, "0") });
  const references = [];
  for (const copy of [request, structuredClone(request)]) {
    const result = await service.create(copy);
    assert.equal(result.status, "confirmed");
    references.push(result.reservation.confirmationReference);
  }
  assert.notEqual(...references);
});

test("sólo un comprobante válido y vigente se puede recuperar tras navegar o recargar", () => {
  const codec = createDemoReceiptCodec(secret);
  assert.deepEqual(codec.read(undefined, fixedNow), { status: "absent" });
  assert.deepEqual(codec.read(reference, fixedNow), { status: "invalid" });
  const token = codec.issue(receipt, fixedNow);
  assert.deepEqual(codec.read(token, fixedNow + 1000), { status: "confirmed", receipt });
  assert.deepEqual(codec.read(token, fixedNow + demoReceiptMaxAge * 1000), { status: "expired" });
  assert.deepEqual(createDemoReceiptCodec(Buffer.alloc(32, 5)).read(token, fixedNow), { status: "invalid" });
});

test("rechaza un token manipulado o un comprobante con campos personales aun si está firmado", () => {
  const codec = createDemoReceiptCodec(secret);
  const token = codec.issue(receipt, fixedNow);
  const [body, signature] = token.split(".");
  assert.doesNotMatch(Buffer.from(body, "base64url").toString("utf8"), /fullName|email|phone|example\.test/);
  const bad = Buffer.from(JSON.stringify({ version: 1, expiresAt: fixedNow + 1000, receipt: { ...receipt, ...contact } }))
    .toString("base64url");
  assert.deepEqual(codec.read(bad + "." + signature, fixedNow), { status: "invalid" });
  const signed = createHmac("sha256", secret).update(bad).digest("base64url");
  assert.deepEqual(codec.read(bad + "." + signed, fixedNow), { status: "invalid" });
  assert.throws(() => codec.issue({ ...receipt, ...contact }, fixedNow));
});
