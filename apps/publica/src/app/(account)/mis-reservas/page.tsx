import { routes } from "@/config/routes";
import { MyReservationsScreen } from "@/features/account/components/MyReservationsScreen";
import { requireCustomerSession } from "@/features/auth/services/request-auth";

export default async function MyReservationsPage() {
  await requireCustomerSession(routes.myReservations);
  return <MyReservationsScreen />;
}
