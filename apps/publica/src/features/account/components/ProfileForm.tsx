"use client";

import { useActionState, useRef, useState } from "react";
import { contactNameLimit, contactPhoneLimit } from "@/lib/contact-fields";
import { updateProfile } from "../actions/update-profile";
import type { ProfileUpdateState } from "../services/customer-profile";
import type { CustomerProfile } from "../types/customer-profile";

const fieldStyle = "min-h-11 w-full rounded-md border border-stone-500 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const buttonStyle = "min-h-11 rounded-md px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";
const messages = {
  invalid: "Revisa los campos indicados. Sólo se pueden solicitar cambios de nombre y teléfono.",
  unavailable: "La actualización todavía no está disponible. Tu perfil permanece igual.",
  expired: "La sesión caducó. Vuelve a iniciar sesión para continuar.",
  unauthorized: "Inicia sesión para modificar el perfil.",
  error: "No pudimos verificar tu perfil. Intenta de nuevo más tarde.",
};

function ProfileEditor({ profile, onCancel }: { profile: Pick<CustomerProfile, "fullName" | "phone">; onCancel: () => void }) {
  const [state, action, pending] = useActionState<ProfileUpdateState, FormData>(updateProfile, { status: "idle" });
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const errors = state.status === "invalid" ? state.errors : {};

  return (
    <form action={action} aria-busy={pending} noValidate className="space-y-3">
      <fieldset disabled={pending} className="space-y-4">
        <legend className="sr-only">Campos editables</legend>
        <div className="space-y-1">
          <label htmlFor="profile-name" className="block font-medium">Nombre completo</label>
          <input id="profile-name" name="fullName" required autoComplete="name" maxLength={contactNameLimit}
            value={fullName} onChange={(event) => setFullName(event.target.value)} className={fieldStyle}
            aria-invalid={errors.fullName ? true : undefined} aria-describedby={errors.fullName ? "profile-name-error" : undefined} />
          {errors.fullName && <p id="profile-name-error" className="text-sm text-red-800">{errors.fullName}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="profile-phone" className="block font-medium">Teléfono (opcional)</label>
          <input id="profile-phone" name="phone" type="tel" autoComplete="tel" maxLength={contactPhoneLimit}
            value={phone} onChange={(event) => setPhone(event.target.value)} className={fieldStyle}
            aria-invalid={errors.phone ? true : undefined} aria-describedby={errors.phone ? "profile-phone-error" : undefined} />
          {errors.phone && <p id="profile-phone-error" className="text-sm text-red-800">{errors.phone}</p>}
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" className={`${buttonStyle} bg-emerald-900 text-white disabled:opacity-65`}>
            Solicitar actualización
          </button>
          <button type="button" onClick={onCancel} className={`${buttonStyle} border border-stone-500 disabled:opacity-65`}>
            Cancelar edición
          </button>
        </div>
      </fieldset>
      {pending && <p role="status">Validando los datos…</p>}
      {!pending && state.status !== "idle" && <p role="alert">{messages[state.status]}</p>}
    </form>
  );
}

export function ProfileForm({ profile }: { profile: Pick<CustomerProfile, "fullName" | "phone"> }) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold" ref={heading} tabIndex={-1}>Edición del perfil</h2>
      <p>El correo es de sólo lectura. Puedes probar la validación de nombre y teléfono.</p>
      <button type="button" ref={trigger} hidden={editing} className={`${buttonStyle} border border-stone-500`}
        onClick={() => { setEditing(true); heading.current?.focus(); }}>Editar perfil</button>
      {editing && <ProfileEditor profile={profile} onCancel={() => {
        setEditing(false);
        requestAnimationFrame(() => trigger.current?.focus());
      }} />}
    </section>
  );
}
