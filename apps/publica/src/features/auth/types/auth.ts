import type { CustomerProfile } from "@/features/account/types/customer-profile";

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput extends LoginInput {
  fullName: string;
}

export interface AuthSession {
  kind: "demo";
  customer: CustomerProfile;
  expiresAt: number;
}

export type SessionResult =
  | { status: "active"; session: AuthSession }
  | { status: "absent" | "expired" | "invalid" | "unconfigured" | "error" };

export type AuthResult =
  | { status: "signed-in"; token: string; session: AuthSession }
  | { status: "credentials" | "invalid" | "unconfigured" | "unavailable" | "error" };
