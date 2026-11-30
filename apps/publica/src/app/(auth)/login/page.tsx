import { redirect } from "next/navigation";
import { signInCustomer } from "@/features/auth/actions/customer-auth";
import { LoginScreen } from "@/features/auth/components/LoginScreen";
import { getCurrentCustomerSession } from "@/features/auth/services/request-auth";
import { getAccountDestination } from "@/features/auth/utils/account-destination";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { returnTo, reason } = await searchParams;
  const destination = getAccountDestination(returnTo);
  const session = await getCurrentCustomerSession();
  if (session.status === "active") redirect(destination);
  return <LoginScreen configured={session.status !== "unconfigured"}
    expired={session.status === "expired" || reason === "expired"}
    submitAction={signInCustomer.bind(null, destination)} />;
}
