import type { ReactNode } from "react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { demoRestaurantSlug } from "@/config/routes";
import { PublicAccountLinks } from "@/features/auth/components/PublicAccountLinks";
import { dataServices } from "@/lib/data-services";

export const dynamicParams = false;

export async function generateStaticParams() {
  const restaurants = await dataServices.restaurants.list();

  return [...restaurants.map(({ slug }) => ({ slug })), { slug: demoRestaurantSlug }];
}

export default function RestaurantLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicHeader directoryLabel="Volver al directorio" accountLinks={<PublicAccountLinks />} />
      {children}
    </>
  );
}
