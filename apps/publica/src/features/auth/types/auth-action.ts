import type { AuthFieldErrors } from "../utils/auth-input";

export type AuthActionState =
  | { status: "invalid"; errors: AuthFieldErrors }
  | { status: "idle" | "credentials" | "unconfigured" | "unavailable" | "error" };

export type SubmitAuth = (previous: AuthActionState, form: FormData) => Promise<AuthActionState>;
