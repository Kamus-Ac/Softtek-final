import { routes } from "@/config/routes";

type AccountDestination = typeof routes.profile | typeof routes.myReservations;

export function getAccountDestination(value: unknown): AccountDestination {
  return value === routes.myReservations ? routes.myReservations : routes.profile;
}

export function getLoginPath(destination: AccountDestination, expired = false) {
  const params = new URLSearchParams({ returnTo: destination });
  if (expired) params.set("reason", "expired");
  return `${routes.login}?${params}`;
}
