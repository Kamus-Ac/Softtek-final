import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AccountNavigation } from "@/components/layout/AccountNavigation";
import { SignOutForm } from "@/features/auth/components/SignOutForm";
import { getCurrentCustomerSession } from "@/features/auth/services/request-auth";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const result = await getCurrentCustomerSession();
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <header><AccountNavigation sessionAction={result.status === "active" ? <SignOutForm /> : null} /></header>
      {children}
    </div>
  );
}
