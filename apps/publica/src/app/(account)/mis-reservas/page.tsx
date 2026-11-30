import { cache } from "react";
import { AccountNavigation } from "@/components/layout/AccountNavigation";
import { routes } from "@/config/routes";
import { MyReservationsScreen } from "@/features/account/components/MyReservationsScreen";
import { readCustomerProfile } from "@/features/account/services/customer-profile";
import { loadCustomerReservations, readReservationTab } from "@/features/account/services/customer-reservations";
import { SignOutForm } from "@/features/auth/components/SignOutForm";
import { requireCustomerSession } from "@/features/auth/services/request-auth";
import { dataServices } from "@/lib/data-services";

const getRequestTime = cache(() => Date.now());

export default async function MyReservationsPage({ searchParams }: PageProps<"/mis-reservas">) {
  const session = await requireCustomerSession(routes.myReservations);
  const customer = readCustomerProfile({ status: "active", session });
  const tab = readReservationTab((await searchParams).tab);
  const result = customer.status === "available"
    ? await loadCustomerReservations(dataServices.reservationHistory, dataServices.restaurants, customer.profile.id, tab, getRequestTime())
    : { status: "incompatible" } as const;
  return (
    <>
      <header><AccountNavigation current={routes.myReservations} sessionAction={<SignOutForm />} /></header>
      <MyReservationsScreen tab={tab} result={result} />
    </>
  );
}
