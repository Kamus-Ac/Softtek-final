import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import "./helpers/page-renderer-loader.mjs";

const { readAuthForm, validateLogin } = await import("../src/features/auth/utils/auth-input.ts");
const { getAccountDestination, getLoginPath } = await import("../src/features/auth/utils/account-destination.ts");
const { readDemoPasswordDigest, isLoopbackAuthHost } = await import("../src/features/auth/services/demo-auth-config.ts");
const { createDemoAuthService, unconfiguredAuthService, demoAuthCookie, demoAuthMaxAge } =
  await import("../src/features/auth/services/demo-auth-service.ts");
const { createDemoReceiptCodec, demoReceiptCookie } = await import("../src/features/reservations/utils/demo-receipt.ts");
const { demoCustomer } = await import("../src/mocks/auth.ts");

const password = " Clave-ficticia-Local27! ";
const credentials = { email: demoCustomer.email, password };
const digest = createHash("sha256").update(password, "utf16le").digest("hex");
const secret = Buffer.alloc(32, 19);
const fixedTime = Date.parse("2036-06-10T18:00:00Z");
const service = (now = () => fixedTime, key = secret) => createDemoAuthService({ digest, secret: key, now });
const configuration = { NODE_ENV: "development", PUBLICA_DEMO_AUTH: "1", PUBLICA_DEMO_AUTH_PASSWORD_SHA256: digest };

function fields(values) {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.append(name, value);
  return data;
}

test("valida el nombre y correo y conserva cada carácter de la contraseña", () => {
  const form = fields({ fullName: "  María 山田 O’Neill  ", email: " cliente-demo@example.test ",
    password, confirmPassword: password });
  assert.deepEqual(readAuthForm("register", form), {
    input: { ...credentials, fullName: "María 山田 O’Neill" }, errors: {},
  });
  assert.ok(validateLogin({ ...credentials, email: "invitado@example..test" }).errors.email);
  for (const fullName of ["", " ".repeat(12), "A".repeat(121), "Cliente\u0000Ficticio"]) {
    assert.ok(readAuthForm("register", fields({ ...credentials, confirmPassword: password, fullName })).errors.fullName);
  }
});

test("registro aplica la política provisional y descarta la confirmación del modelo", () => {
  for (const value of ["", "a".repeat(11), "a".repeat(129)]) {
    assert.ok(readAuthForm("register", fields({ email: demoCustomer.email, fullName: "Prueba", password: value,
      confirmPassword: value })).errors.password);
  }
  for (const value of [password.trim(), password + "!"]) {
    assert.ok(readAuthForm("register", fields({ ...credentials, fullName: "Prueba", confirmPassword: value })).errors.confirmPassword);
  }
  const valid = readAuthForm("register", fields({ ...credentials, fullName: "Prueba", confirmPassword: password }));
  assert.equal("confirmPassword" in valid.input, false);
  assert.ok(validateLogin({ email: demoCustomer.email, password: "x" }).input);
});

test("rechaza campos requeridos ausentes, repetidos o de tipo incorrecto", () => {
  assert.equal(readAuthForm("login", new FormData()).input, null);
  assert.equal(validateLogin({ email: [], password: 37 }).input, null);
  for (const key of ["email", "fullName", "password", "confirmPassword"]) {
    const form = fields({ ...credentials, fullName: "Prueba", confirmPassword: password });
    form.append(key, "otro");
    assert.ok(readAuthForm("register", form).errors[key]);
  }
  const file = fields({ email: demoCustomer.email, password: new File(["test"], "test.txt") });
  assert.ok(readAuthForm("login", file).errors.password);
});

test("autenticación deshabilitada por defecto y en producción aunque existan variables", async () => {
  assert.equal(readDemoPasswordDigest(configuration, true), digest);
  for (const env of [{}, { ...configuration, NODE_ENV: "production" }, { ...configuration, PUBLICA_DEMO_AUTH: "true" },
    { ...configuration, PUBLICA_DEMO_AUTH_PASSWORD_SHA256: "falta" }]) assert.equal(readDemoPasswordDigest(env, true), null);
  assert.equal(readDemoPasswordDigest(configuration, false), null);
  assert.deepEqual(await unconfiguredAuthService.login(credentials), { status: "unconfigured" });
  assert.deepEqual(await unconfiguredAuthService.register({ ...credentials, fullName: "Prueba" }), { status: "unconfigured" });
  assert.deepEqual(await unconfiguredAuthService.getSession("valor"), { status: "unconfigured" });
});

test("el servicio demostrativo sólo admite un host de loopback", () => {
  for (const host of ["localhost:3101", "127.0.0.1", "[::1]:3101"]) assert.equal(isLoopbackAuthHost(host, null), true);
  for (const host of ["localhost.evil.test", "127.0.0.1.evil.test", "127.0.0.1:3101\n", "localhost, example.test",
    "http://localhost", null]) assert.equal(isLoopbackAuthHost(host, null), false);
  assert.equal(isLoopbackAuthHost("localhost", "example.test"), false);
});

test("sólo inicia sesión la identidad de prueba con el secreto configurado", async () => {
  const auth = service();
  assert.deepEqual(await auth.login({ ...credentials, email: "otra-cuenta@example.test" }), { status: "credentials" });
  assert.deepEqual(await auth.login({ ...credentials, password: password.trim() }), { status: "credentials" });
  assert.deepEqual(await auth.login({ ...credentials, password: "incorrecta" }), { status: "credentials" });
  assert.deepEqual(await auth.login({ email: "", password: [] }), { status: "invalid" });
  assert.deepEqual(await auth.register({ ...credentials, fullName: "Prueba" }), { status: "unavailable" });
  const result = await auth.login({ ...credentials, email: demoCustomer.email.toUpperCase() });
  assert.equal(result.status, "signed-in");
  assert.deepEqual(result.session, { kind: "demo", customer: demoCustomer, expiresAt: fixedTime + demoAuthMaxAge * 1000 });
  assert.equal(JSON.stringify(result).includes(password), false);
  assert.equal(JSON.stringify(result).includes(digest), false);
  assert.equal(result.token.includes(demoCustomer.email), false);
});

test("una sesión firmada verifica su vigencia, integridad y clave", async () => {
  let now = fixedTime;
  const auth = service(() => now);
  const { token, session } = await auth.login(credentials);
  assert.deepEqual(await auth.getSession(), { status: "absent" });
  assert.deepEqual(await auth.getSession(token), { status: "active", session });
  assert.deepEqual(await auth.getSession(token + "x"), { status: "invalid" });
  const tampered = token.replace(String(session.expiresAt), String(session.expiresAt + 1));
  assert.deepEqual(await auth.getSession(tampered), { status: "invalid" });
  assert.deepEqual(await service(() => now, Buffer.alloc(32, 33)).getSession(token), { status: "invalid" });
  now = session.expiresAt;
  assert.deepEqual(await auth.getSession(token), { status: "expired" });
});

test("sesión y comprobante de invitado no son intercambiables", async () => {
  const auth = service();
  const { token } = await auth.login(credentials);
  const booking = createDemoReceiptCodec(secret);
  const receipt = booking.issue({
    restaurantName: "Casa Oliva", date: "2036-06-10", localDate: "2036-06-10", partySize: 2,
    timeZone: "America/Mexico_City", startsAt: "2036-06-10T19:00:00Z", label: "13:00",
    reference: "DEMO-" + "A".repeat(32), status: "confirmed",
  }, fixedTime);
  assert.notEqual(demoAuthCookie, demoReceiptCookie);
  assert.deepEqual(await auth.getSession(receipt), { status: "invalid" });
  assert.deepEqual(booking.read(token, fixedTime), { status: "invalid" });
});

test("el regreso al iniciar sesión sólo acepta destinos explícitos de cuenta", () => {
  assert.equal(getAccountDestination("/perfil"), "/perfil");
  assert.equal(getAccountDestination("/mis-reservas"), "/mis-reservas");
  assert.equal(getLoginPath("/mis-reservas", true), "/login?returnTo=%2Fmis-reservas&reason=expired");
  for (const value of ["https://example.test", "//example.test", "/%2fexample.test", "%2Fmis-reservas", "/\\example.test",
    "/mis-reservas?x=1", "/login", "/editor/demo-restaurant", ["/mis-reservas"], undefined]) {
    assert.equal(getAccountDestination(value), "/perfil");
  }
});
