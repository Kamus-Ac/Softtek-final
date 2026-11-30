import { routes } from "@/config/routes";
import { ProfileScreen } from "@/features/account/components/ProfileScreen";
import { requireCustomerSession } from "@/features/auth/services/request-auth";

export default async function ProfilePage() {
  const session = await requireCustomerSession(routes.profile);
  return <ProfileScreen customer={session.customer} />;
}
