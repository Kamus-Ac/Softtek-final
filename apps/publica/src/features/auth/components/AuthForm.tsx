'use client';
import { useId, useState } from 'react';
import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import {
  useCustomer,
  useCustomerApi,
} from '@/features/auth/components/CustomerSession';
import { errorMessage } from '@/lib/format';
import type { Session } from '@/types/domain';

export type AuthMode = 'login' | 'register';

function IconField({
  icon,
  label,
  after,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  icon: ReactNode;
  label: string;
  after?: ReactNode;
}) {
  const id = useId();
  // El botón extra (mostrar contraseña) queda fuera del <label> para que el
  // nombre accesible del campo sea solo su etiqueta.
  return (
    <div className="go-field">
      <label htmlFor={id}>{label}</label>
      <span className="go-input">
        {icon}
        <input id={id} {...input} />
        {after}
      </span>
    </div>
  );
}

/**
 * Registro e inicio de sesión de clientes de Zomak-Go. La cuenta solo guarda
 * nombre, correo y contraseña (la API la guarda con hash Argon2 en `users`).
 * Se usa en /cuenta y dentro del formulario de reserva para rellenar los datos.
 */
export function AuthForm({
  initialMode = 'login',
  defaults,
  onDone,
  onModeChange,
  compact = false,
}: {
  initialMode?: AuthMode;
  defaults?: { email?: string; password?: string };
  onDone?: (session: Session) => void;
  onModeChange?: (mode: AuthMode) => void;
  compact?: boolean;
}) {
  const { save } = useCustomer();
  const api = useCustomerApi();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);
  const register = mode === 'register';

  async function submit(event: FormEvent<HTMLFormElement>) {
    // El formulario puede ir dentro del de reserva: no dejar que lo envíe.
    event.preventDefault();
    event.stopPropagation();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const next = await api.post<Session>(
        register ? '/api/auth/register' : '/api/auth/login',
        input,
      );
      if (next.user.role !== 'customer')
        throw new Error(
          'Esta sección es para clientes. El equipo entra en Gestión.',
        );
      save(next);
      onDone?.(next);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={'go-auth' + (compact ? ' is-compact' : '')}>
      <div className="go-toggle" role="group" aria-label="Tipo de acceso">
        <button
          type="button"
          aria-pressed={!register}
          onClick={() => {
            setMode('login');
            setError('');
            onModeChange?.('login');
          }}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          aria-pressed={register}
          onClick={() => {
            setMode('register');
            setError('');
            onModeChange?.('register');
          }}
        >
          Crear cuenta
        </button>
      </div>
      <form
        className="go-auth-form"
        data-form={register ? 'register' : 'login'}
        onSubmit={(event) => void submit(event)}
        key={mode}
      >
        {register && (
          <IconField
            icon={<User size={17} aria-hidden />}
            label="Nombre"
            name="name"
            autoComplete="name"
            maxLength={200}
            required
          />
        )}
        <IconField
          icon={<Mail size={17} aria-hidden />}
          label="Correo"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={register ? '' : defaults?.email}
          required
        />
        <IconField
          icon={<Lock size={17} aria-hidden />}
          label="Contraseña"
          name="password"
          type={visible ? 'text' : 'password'}
          autoComplete={register ? 'new-password' : 'current-password'}
          minLength={register ? 8 : undefined}
          defaultValue={register ? '' : defaults?.password}
          required
          after={
            <button
              type="button"
              className="go-eye"
              aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              onClick={() => setVisible((value) => !value)}
            >
              {visible ? (
                <EyeOff size={17} aria-hidden />
              ) : (
                <Eye size={17} aria-hidden />
              )}
            </button>
          }
        />
        {register && (
          <small className="go-hint">
            Mínimo 8 caracteres. Solo guardamos tu nombre, correo y contraseña
            (cifrada).
          </small>
        )}
        <p className="form-error" role="alert">
          {error}
        </p>
        <button className="go-primary" disabled={busy}>
          {busy ? 'Un momento…' : register ? 'Crear mi cuenta' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
