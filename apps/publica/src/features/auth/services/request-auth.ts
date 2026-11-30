import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { isLocalDemoAuthProcess, isLoopbackAuthHost, readDemoPasswordDigest } from "./demo-auth-config";
import { demoAuthCookie, getDemoAuthService, unconfiguredAuthService } from "./demo-auth-service";
import type { SessionResult } from "../types/auth";
import { getLoginPath } from "../utils/account-destination";

export const getRequestAuth = cache(async () => {
  const digest = readDemoPasswordDigest(process.env, isLocalDemoAuthProcess());
  if (digest) {
    const request = await headers();
    if (isLoopbackAuthHost(request.get("host"), request.get("x-forwarded-host"))) {
      return { service: getDemoAuthService(digest), configured: true };
    }
  }
  return { service: unconfiguredAuthService, configured: false };
});

export const getCurrentCustomerSession = cache(async (): Promise<SessionResult> => {
  const auth = await getRequestAuth();
  if (!auth.configured) return { status: "unconfigured" };
  const token = (await cookies()).get(demoAuthCookie)?.value;
  return auth.service.getSession(token);
});

export async function requireCustomerSession(destination: Parameters<typeof getLoginPath>[0]) {
  const result = await getCurrentCustomerSession();
  if (result.status === "active") return result.session;
  redirect(getLoginPath(destination, result.status === "expired"));
}
