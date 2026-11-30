import { AccountNavigation } from "@/components/layout/AccountNavigation";
import { routes } from "@/config/routes";
import { ProfileScreen } from "@/features/account/components/ProfileScreen";
import { readCustomerProfile } from "@/features/account/services/customer-profile";
import { SignOutForm } from "@/features/auth/components/SignOutForm";
import { getCurrentCustomerSession, requireCustomerSession } from "@/features/auth/services/request-auth";

export default async function ProfilePage() {
  const session = await getCurrentCustomerSession();
  if (session.status === "error") return <ProfileScreen result={{ status: "error" }} />;
  if (session.status !== "active") await requireCustomerSession(routes.profile);
  return (
    <>
      <header><AccountNavigation current={routes.profile} sessionAction={<SignOutForm />} /></header>
      <ProfileScreen result={readCustomerProfile(session)} />
    </>
  );
}
