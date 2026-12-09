'use client';
import { useEffect, useState } from 'react';
import type { Reservation, Restaurant } from '@/types/domain';
import {
  useCustomer,
  useCustomerApi,
} from '@/features/auth/components/CustomerSession';
import { DirectorySection } from './DirectorySection';

/** "Vuelve a visitar": restaurantes donde el cliente con sesión ya reservó. */
export function ReturnToSection({
  restaurants,
}: {
  restaurants: Restaurant[];
}) {
  const { session } = useCustomer();
  const api = useCustomerApi();
  const [slugs, setSlugs] = useState<string[]>([]);
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    api
      .request<Reservation[]>('/api/customer/reservations')
      .then((rows) => {
        if (!cancelled)
          setSlugs([...new Set(rows.map((row) => row.restaurant.slug))]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [api, session]);
  const visited = session
    ? restaurants.filter((r) => slugs.includes(r.slug))
    : [];
  if (!visited.length) return null;
  return <DirectorySection title="Vuelve a visitar" restaurants={visited} />;
}
