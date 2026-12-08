'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createApiClient } from '@/lib/api-client';
import { errorMessage } from '@/lib/format';
import { initialTab, tabsFor } from '@/config/navigation';
import type {
  Session,
  Restaurant,
  Tab,
  WorkspaceData,
  Table,
  User,
  Order,
  Product,
  Reservation,
  Reports,
  VisionEvent,
  Mail,
  Modal,
} from '@/types/domain';

export function useWorkspace() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [rid, setRid] = useState('demo');
  const [tab, setTab] = useState<Tab>('dashboard');
  const [data, setData] = useState<WorkspaceData>({});
  const [offline, setOffline] = useState(false);
  const [connection, setConnection] = useState('Conectando…');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');
  const [revision, setRevision] = useState(0);
  const [modal, setModal] = useState<Modal | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const orderLoadScope = useRef(0);
  const base = '/api/restaurants/' + encodeURIComponent(rid);
  const restaurant = restaurants.find((r) => r.id === rid);
  const invalidate = useCallback(() => {
    orderLoadScope.current++;
    localStorage.removeItem('rp-session');
    setSession(null);
    setModal(null);
    setData({});
    setError('');
    setLoadError('');
  }, []);
  const api = useMemo(() => {
    // Construct the client when a request runs, never call an event callback
    // (which invalidates in-flight work) while React is rendering.
    const client = () =>
      createApiClient({
        getSession: () => session,
        onUnauthorized: invalidate,
      });
    return {
      request: <T>(path: string, options: RequestInit = {}) =>
        client().request<T>(path, options),
      post: <T>(path: string, body: unknown = {}) =>
        client().post<T>(path, body),
      blob: (path: string, signal?: AbortSignal) => client().blob(path, signal),
    };
  }, [session, invalidate]);
  const refresh = useCallback(() => {
    setOffline(false);
    setError('');
    setRevision((value) => value + 1);
  }, []);
  const navigate = (next: Tab, entityId?: string) => {
    if (session && tabsFor(session.user.role).some(([id]) => id === next)) {
      setTab(next);
      setTargetId(entityId || null);
      if (next !== tab) setData({});
      setModal(null);
      setError('');
      setLoadError('');
    }
  };

  const initialize = useCallback(
    async (saved: Session, preferredRid?: string) => {
      const client = createApiClient({ getSession: () => saved });
      try {
        const user = await client.request<User>('/api/auth/me');
        if (user.role === 'customer')
          throw new Error('Las cuentas de cliente entran en el sitio público.');
        const list = await client.request<Restaurant[]>('/api/restaurants');
        if (!list.length) throw new Error('No hay restaurantes en la sesión');
        const selected = list.find((r) => r.id === preferredRid) || list[0];
        const next = { ...saved, user };
        localStorage.setItem('rp-session', JSON.stringify(next));
        localStorage.setItem(
          'rp-profile-' + selected.id,
          JSON.stringify(selected),
        );
        setSession(next);
        setRestaurants(list);
        setRid(selected.id);
        setTab(initialTab(user.role));
        setOffline(false);
      } catch (error) {
        const cached = localStorage.getItem(
          'rp-profile-' + (preferredRid || saved.user.restaurantId || 'demo'),
        );
        if (
          !(error instanceof Error) ||
          !error.message.includes('No se puede conectar') ||
          !cached
        )
          throw error;
        const profile = JSON.parse(cached) as Restaurant;
        setSession(saved);
        setRestaurants([profile]);
        setRid(profile.id);
        setTab('floor');
        setOffline(true);
        setConnection('Sin conexión · solo consulta');
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const saved = JSON.parse(localStorage.getItem('rp-session') || 'null');
        if (saved?.accessToken && saved?.user && active)
          await initialize(
            saved,
            localStorage.getItem('rp-restaurant') || undefined,
          );
      } catch {
        if (active) {
          localStorage.removeItem('rp-session');
          setSession(null);
        }
      } finally {
        if (active) setReady(true);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, [initialize]);

  useEffect(() => {
    if (!session || tab === 'dashboard') return;
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        let next: WorkspaceData = {};
        if (tab === 'floor') {
          const key = 'rp-floor-' + session!.user.id + '-' + rid;
          try {
            const tables = await api.request<Table[]>(base + '/tables');
            localStorage.setItem(
              key,
              JSON.stringify({ tables, at: new Date().toISOString() }),
            );
            next = { tables };
          } catch (error) {
            const cache = JSON.parse(localStorage.getItem(key) || 'null');
            if (!cache || !String(error).includes('No se puede conectar'))
              throw error;
            next = { tables: cache.tables };
            if (active) {
              setOffline(true);
              setConnection('Sin conexión · solo consulta');
            }
          }
        } else if (tab === 'orders' || tab === 'kitchen')
          next = { orders: await api.request<Order[]>(base + '/orders') };
        else if (tab === 'products')
          next = { products: await api.request<Product[]>(base + '/products') };
        else if (tab === 'reservations')
          next = {
            reservations: await api.request<Reservation[]>(
              base + '/reservations',
            ),
            reservationFetchedAt: new Date().toISOString(),
          };
        else if (tab === 'users')
          next = { users: await api.request<User[]>(base + '/users') };
        else if (tab === 'reports')
          next = { reports: await api.request<Reports>(base + '/reports') };
        else if (tab === 'alerts')
          next = {
            events: await api.request<VisionEvent[]>(base + '/vision-events'),
          };
        else if (tab === 'mail')
          next = { mail: await api.request<Mail[]>(base + '/mail') };
        if (active) setData(next);
      } catch (error) {
        if (active) setLoadError(errorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [session, rid, tab, revision, api, base]);

  useEffect(() => {
    if (!session || offline) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let ws: WebSocket;
    const seenAlerts = new Set<string>();
    // Aviso a meseros y gerencia: mesa ocupada sin atención por encima del umbral.
    const announceUnattended = async () => {
      try {
        const events = await api.request<VisionEvent[]>(
          base + '/vision-events',
        );
        const fresh = events.find(
          (event) =>
            event.eventType === 'table_unattended' &&
            !event.acknowledgedAt &&
            !seenAlerts.has(event.id),
        );
        events.forEach((event) => seenAlerts.add(event.id));
        if (!fresh || !active) return;
        const wait = Math.floor((fresh.payload.secondsSinceService || 0) / 60);
        const message = `Mesa ${fresh.tableId} lleva ${wait} min sin atención`;
        setToast(message);
        if (
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        )
          new Notification('Zomak · Mesa sin atender', { body: message });
      } catch {
        // El aviso es complementario: la alerta sigue en la pestaña Alertas.
      }
    };
    let pending = false;
    const flush = () => {
      if (!active || !pending || document.visibilityState !== 'visible') return;
      const editing =
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(
          document.activeElement?.tagName || '',
        ) || document.querySelector('dialog[open]');
      if (editing) return;
      pending = false;
      // Passive updates must not erase an operation error or an open draft.
      setRevision((value) => value + 1);
    };
    const onFocusOut = () => queueMicrotask(flush);
    const pendingTimer = window.setInterval(flush, 500);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('visibilitychange', flush);
    const connect = () => {
      ws = new WebSocket(
        (process.env.NEXT_PUBLIC_BETA_API || 'http://127.0.0.1:3150').replace(
          /^http/,
          'ws',
        ) + '/ws',
      );
      ws.onopen = () =>
        ws.send(
          JSON.stringify({ token: session.accessToken, restaurantId: rid }),
        );
      ws.onmessage = (event) => {
        const result = JSON.parse(event.data);
        if (result.type === 'connected') {
          setConnection('En vivo');
          pending = true;
          flush();
          return;
        }
        // El estado de mesas llega cada análisis; su panel ya lo consulta solo.
        if (result.entity === 'tables-state') return;
        if (result.entity === 'vision-events') void announceUnattended();
        if (String(result.entity).startsWith('vision')) {
          setToast('Actualización de visión recibida');
          if (audio.current) {
            const oscillator = audio.current.createOscillator();
            const gain = audio.current.createGain();
            gain.gain.value = 0.08;
            oscillator.connect(gain).connect(audio.current.destination);
            oscillator.start();
            oscillator.stop(audio.current.currentTime + 0.15);
          }
        }
        pending = true;
        flush();
      };
      ws.onclose = () => {
        if (active) {
          setConnection('Reconectando…');
          timer = setTimeout(connect, 3000);
        }
      };
    };
    connect();
    return () => {
      active = false;
      clearTimeout(timer);
      window.clearInterval(pendingTimer);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', flush);
      ws?.close();
    };
  }, [session, rid, offline, api, base]);

  useEffect(() => {
    const reconnect = () => {
      setOffline(false);
    };
    const disconnect = () => {
      setOffline(true);
      setConnection('Sin conexión · solo consulta');
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', disconnect);
    return () => {
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', disconnect);
    };
  }, []);
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator)
      void navigator.serviceWorker.register(
        '/sw.js?v=' + encodeURIComponent(process.env.ZOMAK_SW_VERSION || ''),
      );
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function login(values: Record<string, FormDataEntryValue>) {
    setBusy(true);
    setError('');
    try {
      const next = await api.post<Session>('/api/auth/login', values);
      await initialize(next);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      if (session) {
        localStorage.removeItem('rp-floor-' + session.user.id + '-' + rid);
        await api.post('/api/auth/logout');
      }
    } finally {
      invalidate();
    }
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function mutate<T>(
    path: string,
    method = 'POST',
    body: unknown = {},
  ): Promise<T> {
    if (offline) throw new Error('Esta acción requiere conexión con la API');
    const result = await api.request<T>(
      path.startsWith('/api') ? path : base + path,
      {
        method,
        ...(method === 'DELETE' ? {} : { body: JSON.stringify(body) }),
      },
    );
    refresh();
    return result;
  }
  const selectRestaurant = (id: string) => {
    orderLoadScope.current++;
    setRid(id);
    localStorage.setItem('rp-restaurant', id);
    const selected = restaurants.find((r) => r.id === id);
    if (selected)
      localStorage.setItem('rp-profile-' + id, JSON.stringify(selected));
    setModal(null);
    setTargetId(null);
    setData({});
    setError('');
    setLoadError('');
    setTab('dashboard');
  };
  async function newOrder(tableId?: string) {
    const scope = ++orderLoadScope.current;
    let tables: Table[], products: Product[];
    try {
      [tables, products] = await Promise.all([
        api.request<Table[]>(base + '/tables', {
          signal: AbortSignal.timeout(10000),
        }),
        api.request<Product[]>(base + '/ordering-menu', {
          signal: AbortSignal.timeout(10000),
        }),
      ]);
    } catch (error) {
      if (scope !== orderLoadScope.current) return;
      throw error;
    }
    if (scope !== orderLoadScope.current) return;
    setModal({
      kind: 'order',
      tables,
      products: products.filter((p) => p.active),
      tableId,
    });
  }
  return {
    session,
    ready,
    restaurants,
    restaurant,
    rid,
    tab,
    data,
    offline,
    connection,
    loading: tab === 'dashboard' ? false : loading,
    busy,
    error: error || loadError,
    toast,
    revision,
    modal,
    targetId,
    setModal,
    setToast,
    setError,
    api,
    base,
    navigate,
    refresh,
    login,
    logout,
    run,
    mutate,
    selectRestaurant,
    newOrder,
    setRestaurants,
    enableSound: async () => {
      audio.current = new AudioContext();
      await audio.current.resume();
      // Mismo gesto del usuario: permiso para avisos de mesas sin atender.
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'default'
      )
        await Notification.requestPermission();
      setToast('Sonido y avisos activados');
    },
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
