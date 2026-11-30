import { contactEmailLimit, contactNameLimit, isContactEmail, isContactName } from "@/lib/contact-fields";
import type { LoginInput, RegisterInput } from "../types/auth";

export const authLimits = { fullName: contactNameLimit, email: contactEmailLimit, passwordMin: 12, passwordMax: 128 } as const;
export type AuthMode = "login" | "register";
export type AuthField = "fullName" | "email" | "password" | "confirmPassword";
export type AuthFieldErrors = Partial<Record<AuthField, string>>;

function getText(form: FormData, field: AuthField) {
  const entries = form.getAll(field);
  return entries.length === 1 && typeof entries[0] === "string" ? entries[0] : "";
}

export function validateLogin(input: { email?: unknown; password?: unknown }) {
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const errors: AuthFieldErrors = {};
  if (!isContactEmail(email)) errors.email = "Indica un correo electrónico válido.";
  if (!password || password.length > authLimits.passwordMax) errors.password = "Indica una contraseña de hasta 128 caracteres.";
  return { errors, input: Object.keys(errors).length ? null : { email, password } satisfies LoginInput };
}

export function readAuthForm(mode: "login", form: FormData): { errors: AuthFieldErrors; input: LoginInput | null };
export function readAuthForm(mode: "register", form: FormData): { errors: AuthFieldErrors; input: RegisterInput | null };
export function readAuthForm(mode: AuthMode, form: FormData) {
  const email = getText(form, "email");
  const password = getText(form, "password");
  const login = validateLogin({ email, password });
  if (mode === "login") return login;

  const fullName = getText(form, "fullName").trim();
  const confirmPassword = getText(form, "confirmPassword");
  const { errors } = login;
  if (!isContactName(fullName)) errors.fullName = "Indica un nombre de hasta 120 caracteres.";
  if (password.length < authLimits.passwordMin || password.length > authLimits.passwordMax) {
    errors.password = "Usa una contraseña de 12 a 128 caracteres.";
  }
  if (!confirmPassword || confirmPassword !== password) errors.confirmPassword = "Repite la misma contraseña.";
  return { errors, input: login.input && !Object.keys(errors).length ? { ...login.input, fullName } : null };
}
