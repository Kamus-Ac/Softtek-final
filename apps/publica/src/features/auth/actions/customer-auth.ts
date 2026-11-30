"use server";

import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { routes } from "@/config/routes";
import { demoAuthCookie, demoAuthMaxAge } from "../services/demo-auth-service";
import { getRequestAuth } from "../services/request-auth";
import type { AuthActionState } from "../types/auth-action";
import { getAccountDestination } from "../utils/account-destination";
import { readAuthForm } from "../utils/auth-input";

export async function signInCustomer(
  returnTo: string, _previous: AuthActionState, form: FormData,
): Promise<AuthActionState> {
  if (!(form instanceof FormData)) return { status: "invalid", errors: {} };
  const { input, errors } = readAuthForm("login", form);
  if (!input) return { status: "invalid", errors };
  try {
    const { service } = await getRequestAuth();
    const result = await service.login(input);
    if (result.status === "invalid") return { status: "invalid", errors: {} };
    if (result.status !== "signed-in") return { status: result.status };
    (await cookies()).set(demoAuthCookie, result.token, {
      httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: demoAuthMaxAge,
    });
  } catch {
    return { status: "error" };
  }
  redirect(getAccountDestination(returnTo), RedirectType.replace);
}

export async function registerCustomer(_previous: AuthActionState, form: FormData): Promise<AuthActionState> {
  if (!(form instanceof FormData)) return { status: "invalid", errors: {} };
  const { input, errors } = readAuthForm("register", form);
  if (!input) return { status: "invalid", errors };
  try {
    const { service } = await getRequestAuth();
    const result = await service.register(input);
    if (result.status === "invalid") return { status: "invalid", errors: {} };
    return { status: result.status === "signed-in" ? "error" : result.status };
  } catch {
    return { status: "error" };
  }
}

export async function signOutCustomer() {
  (await cookies()).set(demoAuthCookie, "", { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 0 });
  redirect(routes.home, RedirectType.replace);
}
