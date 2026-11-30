import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { formatLocalDate, getLocalDateFormatter, parseCalendarDate, parseSlotInstant } from "@/features/availability/utils/availability-date";
import type { ReservationSchedule } from "../types/reservation";

export interface DemoReceipt extends ReservationSchedule {
  reference: string;
  status: "confirmed";
}

export const demoReceiptCookie = "publica-demo-reservation";
export const demoReceiptMaxAge = 600;
const fields = ["restaurantName", "date", "localDate", "partySize", "timeZone", "startsAt", "label", "reference", "status"] as const;

function validateReceipt(input: unknown): DemoReceipt | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const receipt = input as Record<string, unknown>;
  if (Object.keys(receipt).length !== fields.length || fields.some((field) => !Object.hasOwn(receipt, field))) return null;
  const { restaurantName, date, localDate, partySize, timeZone, startsAt, label, reference, status } = receipt;
  if (typeof restaurantName !== "string" || !restaurantName.trim() || restaurantName.length > 200
    || typeof date !== "string" || !parseCalendarDate(date) || typeof localDate !== "string" || !parseCalendarDate(localDate)
    || typeof partySize !== "number" || !Number.isSafeInteger(partySize) || partySize < 1
    || typeof timeZone !== "string" || timeZone.length > 80 || typeof startsAt !== "string" || startsAt.length > 64
    || typeof label !== "string" || !label.trim() || label.length > 80 || status !== "confirmed"
    || typeof reference !== "string" || reference.length !== 37 || !/^DEMO-[\dA-F]{32}$/.test(reference)) return null;
  const formatter = getLocalDateFormatter(timeZone);
  const instant = parseSlotInstant(startsAt);
  if (!formatter || instant === null || formatLocalDate(instant, formatter) !== localDate) return null;
  return { restaurantName, date, localDate, partySize, timeZone, startsAt, label, reference, status };
}

export function createDemoReceiptCodec(secret: Buffer) {
  const sign = (payload: string) => createHmac("sha256", secret).update(payload).digest();
  return {
    issue(receipt: DemoReceipt, now: number) {
      const validated = validateReceipt(receipt);
      if (!validated) throw new Error("Comprobante de demostración incompatible.");
      const payload = Buffer.from(JSON.stringify({ version: 1, expiresAt: now + demoReceiptMaxAge * 1_000,
        receipt: validated })).toString("base64url");
      return `${payload}.${sign(payload).toString("base64url")}`;
    },
    read(token: string | undefined, now: number) {
      if (!token) return { status: "absent" } as const;
      if (token.length > 3000 || !/^[\w-]+\.[\w-]{43}$/.test(token)) return { status: "invalid" } as const;
      const [payload, signature] = token.split(".");
      const expected = sign(payload);
      const provided = Buffer.from(signature, "base64url");
      if (!timingSafeEqual(expected, provided) || provided.toString("base64url") !== signature) {
        return { status: "invalid" } as const;
      }
      try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        const receipt = validateReceipt(data?.receipt);
        if (!receipt || data.version !== 1 || !Number.isSafeInteger(data.expiresAt)) return { status: "invalid" } as const;
        if (data.expiresAt <= now) return { status: "expired" } as const;
        return { status: "confirmed", receipt } as const;
      } catch {
        return { status: "invalid" } as const;
      }
    },
  };
}

const secretKey = Symbol.for("softtek.publica.demo-reservation-secret");
const nodeProcess = process as typeof process & { [secretKey]?: Buffer };

export function getDemoReceiptCodec() {
  // Share only the signing key between bundles in this Node process. No reservations are retained.
  nodeProcess[secretKey] ??= randomBytes(32);
  return createDemoReceiptCodec(nodeProcess[secretKey]);
}
