import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { demoCustomer } from "@/mocks/auth";
import type { AuthSession } from "../types/auth";
import { validateLogin } from "../utils/auth-input";
import type { AuthService } from "./auth-service";

export const demoAuthCookie = "publica-demo-auth";
export const demoAuthMaxAge = 900;

export const unconfiguredAuthService: AuthService = {
  async login() { return { status: "unconfigured" }; },
  async register() { return { status: "unconfigured" }; },
  async getSession() { return { status: "unconfigured" }; },
};

export function createDemoAuthService({ digest, secret, now = Date.now }: {
  digest: string; secret: Buffer; now?: () => number;
}): AuthService {
  const expectedPassword = Buffer.from(digest, "hex");
  if (expectedPassword.length !== 32) return unconfiguredAuthService;
  const sign = (payload: string) => createHmac("sha256", secret)
    .update(`publica-demo-auth:${demoCustomer.id}:${payload}`).digest("base64url");
  const sessionFor = (expiresAt: number): AuthSession => ({ kind: "demo", customer: { ...demoCustomer }, expiresAt });
  return {
    async login(raw) {
      const { input } = validateLogin(raw ?? {});
      if (!input) return { status: "invalid" };
      const hashed = createHash("sha256").update(input.password, "utf16le").digest();
      const validPassword = timingSafeEqual(hashed, expectedPassword);
      if (!validPassword || input.email.toLowerCase() !== demoCustomer.email) return { status: "credentials" };
      const expiresAt = now() + demoAuthMaxAge * 1_000;
      const payload = `v1.${expiresAt}.${randomBytes(16).toString("base64url")}`;
      return { status: "signed-in", token: `${payload}.${sign(payload)}`, session: sessionFor(expiresAt) };
    },
    async register() { return { status: "unavailable" }; },
    async getSession(token) {
      if (!token) return { status: "absent" };
      const format = /^v1\.(\d{1,16})\.[\w-]{22}\.([\w-]{43})$/.exec(token);
      if (!format || format[0] !== token) return { status: "invalid" };
      const [, expiry, signature] = format;
      const expected = sign(token.slice(0, -(signature.length + 1)));
      if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return { status: "invalid" };
      const expiresAt = Number(expiry);
      if (!Number.isSafeInteger(expiresAt)) return { status: "invalid" };
      if (expiresAt <= now()) return { status: "expired" };
      return { status: "active", session: sessionFor(expiresAt) };
    },
  };
}

const secretKey = Symbol.for("softtek.publica.demo-auth-secret");
const nodeProcess = process as typeof process & { [secretKey]?: Buffer };

export function getDemoAuthService(digest: string) {
  nodeProcess[secretKey] ??= randomBytes(32);
  return createDemoAuthService({ digest, secret: nodeProcess[secretKey] });
}
