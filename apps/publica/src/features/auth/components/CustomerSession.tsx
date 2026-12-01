'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type { Session } from '@/types/domain';
import { createApiClient } from '@/lib/api-client';

const Context = createContext<{
  session: Session | null;
  ready: boolean;
  save: (session: Session | null) => void;
}>({ session: null, ready: false, save: () => {} });

export function CustomerSession({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const save = useCallback((next: Session | null) => {
    setSession(next);
    if (next) localStorage.setItem('rp-customer', JSON.stringify(next));
    else localStorage.removeItem('rp-customer');
  }, []);
  useEffect(() => {
    // Storage is browser-only; restore after hydration, never during server rendering.
    queueMicrotask(() => {
      try {
        const saved = JSON.parse(localStorage.getItem('rp-customer') || 'null');
        if (
          saved?.user?.role === 'customer' &&
          typeof saved.accessToken === 'string'
        )
          setSession(saved);
      } catch {
        localStorage.removeItem('rp-customer');
      }
      setReady(true);
    });
  }, []);
  return (
    <Context.Provider value={{ session, ready, save }}>
      {children}
    </Context.Provider>
  );
}

export const useCustomer = () => useContext(Context);
export function useCustomerApi() {
  const { session, save } = useCustomer();
  return useMemo(
    () =>
      createApiClient({
        getSession: () => session,
        onUnauthorized: () => save(null),
      }),
    [session, save],
  );
}
