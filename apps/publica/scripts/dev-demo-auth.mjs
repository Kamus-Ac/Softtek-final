import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

if (process.env.NODE_ENV === "production" || process.env.PUBLICA_DEMO_AUTH !== "1"
    || !/^[a-f\d]{64}$/i.test(process.env.PUBLICA_DEMO_AUTH_PASSWORD_SHA256 ?? "")) {
  throw new Error("Configura PUBLICA_DEMO_AUTH=1 y la huella SHA-256 de una contraseña exclusivamente ficticia.");
}

const hostname = "127.0.0.1";
const port = Number(process.argv[2] ?? 3101);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Indica un puerto TCP válido.");
process.env.NODE_ENV = "development";
process[Symbol.for("softtek.publica.demo-auth-loopback-listener")] = true;
const { default: next } = await import("next");
const app = next({ dev: true, hostname, port, dir: fileURLToPath(new URL("../", import.meta.url)) });
const handle = app.getRequestHandler();
await app.prepare();
createServer((request, response) => handle(request, response)).listen(port, hostname, () => {
  console.log(`Autenticación de demostración local en http://${hostname}:${port}`);
});
