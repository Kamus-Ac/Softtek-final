"use client";

import { useActionState, useState } from "react";
import type { AuthActionState, SubmitAuth } from "../types/auth-action";
import { authLimits, type AuthField, type AuthMode } from "../utils/auth-input";

const fieldStyle = "min-h-11 w-full rounded-md border border-stone-500 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const messages = {
  credentials: "El correo o la contraseña no son válidos.",
  invalid: "Revisa los campos indicados.",
  unconfigured: "La autenticación de clientes todavía no está configurada.",
  unavailable: "El registro de cuentas todavía no está disponible.",
  error: "No pudimos completar la solicitud. Intenta de nuevo.",
};

export function AuthForm({ mode, submitAction }: { mode: AuthMode; submitAction: SubmitAuth }) {
  const [state, action, pending] = useActionState<AuthActionState, FormData>(submitAction, { status: "idle" });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const register = mode === "register";
  const errors = state.status === "invalid" ? state.errors : {};
  const propsFor = (name: AuthField) => ({
    id: `auth-${name}`, name, required: true, className: fieldStyle,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `auth-${name}-error`
      : name === "password" && register ? "auth-password-hint" : undefined,
  });
  const fieldError = (name: AuthField) => errors[name] && (
    <p id={`auth-${name}-error`} className="text-sm text-red-800">{errors[name]}</p>
  );

  return (
    <form action={action} noValidate aria-busy={pending} className="space-y-4 rounded-xl border border-stone-300 bg-white p-4 sm:p-6">
      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <legend className="sr-only">Datos de {register ? "registro" : "acceso"}</legend>
        {register && (
          <div className="space-y-1">
            <label htmlFor="auth-fullName" className="block font-medium">Nombre completo</label>
            <input {...propsFor("fullName")} autoComplete="name" maxLength={authLimits.fullName}
              value={name} onChange={(event) => setName(event.currentTarget.value)} />
            {fieldError("fullName")}
          </div>
        )}
        <div className="space-y-1">
          <label htmlFor="auth-email" className="block font-medium">Correo electrónico</label>
          <input {...propsFor("email")} type="email" autoComplete={register ? "email" : "username"} maxLength={authLimits.email}
            value={email} onChange={(event) => setEmail(event.currentTarget.value)} />
          {fieldError("email")}
        </div>
        <div className="space-y-1">
          <label htmlFor="auth-password" className="block font-medium">Contraseña</label>
          <input {...propsFor("password")} type="password" autoComplete={register ? "new-password" : "current-password"}
            maxLength={authLimits.passwordMax} />
          {register && <p id="auth-password-hint" className="text-sm text-stone-700">De 12 a 128 caracteres.</p>}
          {fieldError("password")}
        </div>
        {register && (
          <div className="space-y-1">
            <label htmlFor="auth-confirmPassword" className="block font-medium">Confirmación de contraseña</label>
            <input {...propsFor("confirmPassword")} type="password" autoComplete="new-password" maxLength={authLimits.passwordMax} />
            {fieldError("confirmPassword")}
          </div>
        )}
        <button type="submit"
          className="min-h-11 rounded-md bg-emerald-900 px-4 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-65">
          {register ? "Solicitar registro" : "Iniciar sesión"}
        </button>
      </fieldset>
      <div aria-live="polite">
        {pending ? <p role="status">Procesando…</p>
          : state.status !== "idle" && <p role="alert" className="text-red-800">{messages[state.status]}</p>}
      </div>
    </form>
  );
}
