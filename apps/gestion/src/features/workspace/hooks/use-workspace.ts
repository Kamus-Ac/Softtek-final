'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiConnectionError,
  ApiError,
  createApiClient,
} from '@/lib/api-client';
import { errorMessage } from '@/lib/format';
import { initialTab, service, tabsFor } from '@/config/navigation';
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

type AlertSnapshot = {
  session: Session;
  base: string;
  events?: VisionEvent[];
  error?: string;
};
type Toast = { message: string; tone: 'success' | 'warning' | 'info' };

export function useWorkspace() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [rid, setRid] = useState('demo');
  const [tab, setTab] = useState<Tab>('dashboard');
  const [data, setData] = useState<WorkspaceData>({});
  const [alertSnapshot, setAlertSnapshot] = useState<AlertSnapshot | null>(
    null,
  );
  const [offline, setOffline] = useState(false);
  const [connection, setConnection] = useState('Conectando…');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [toast, setFeedback] = useState<Toast | null>(null);
  const setToast = useCallback(
    (message: string, tone: Toast['tone'] = 'success') => {
      setFeedback({ message, tone });
    },
    [],
  );
  const [revision, setRevision] = useState(0);
  const [modal, setModal] = useState<Modal | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const orderLoadScope = useRef(0);
  const reloadAlerts = useRef<(() => void) | null>(null);
  const base = '/api/restaurants/' + encodeURIComponent(rid);
  const restaurant = restaurants.find((r) => r.id === rid);
  const alerts =
    alertSnapshot?.session === session && alertSnapshot.base === base
      ? alertSnapshot
      : null;
  const invalidate = useCallback(() => {
    orderLoadScope.current++;
    localStorage.removeItem('rp-session');
    setSession(null);
    setModal(null);
    setData({});
    setAlertSnapshot(null);
    setError('');
    setLoadError('');
    setFeedback(null);
  }, []);
  const api = useMemo(() => {
    // Construct the client when a request runs, never call an event callback
    // (which invalidates in-flight work) while React is rendering.
    const client = () =>
      createApiClient({
        getSession: () => session,
        onUnauthorized: () => {
          invalidate();
          setError(
            'Tu sesión ya no está vigente. Inicia sesión para continuar.',
          );
        },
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
      if (next === 'alerts') reloadAlerts.current?.();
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
        if (!list.length)
          throw new Error(
            'Tu cuenta todavía no tiene un restaurante asignado. Solicita acceso a la persona que administra tu equipo.',
          );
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
        if (!(error instanceof ApiConnectionError) || !cached) throw error;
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
      } catch (error) {
        if (active) {
          localStorage.removeItem('rp-session');
          setSession(null);
          if (error instanceof ApiError && error.status === 401)
            setError(
              'Tu sesión ya no está vigente. Inicia sesión para continuar.',
            );
          else
            setError(
              'No se pudo recuperar tu sesión anterior. ' + errorMessage(error),
            );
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
    if (!session || tab === 'dashboard' || tab === 'alerts') return;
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
            if (!cache || !(error instanceof ApiConnectionError)) throw error;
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
    let alertRequest: AbortController | undefined;
    let announce = false;
    const seenAlerts = new Set<string>();
    const loadAlerts = async (notify = false) => {
      if (!service(session.user.role)) return;
      announce ||= notify;
      alertRequest?.abort();
      const controller = new AbortController();
      alertRequest = controller;
      try {
        const events = await api.request<VisionEvent[]>(
          base + '/vision-events',
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setAlertSnapshot({ session, base, events });
        const fresh = announce
          ? events.find(
              (event) =>
                event.eventType === 'table_unattended' &&
                !event.acknowledgedAt &&
                !seenAlerts.has(event.id),
            )
          : undefined;
        announce = false;
        events.forEach((event) => seenAlerts.add(event.id));
        if (!fresh) return;
        const wait = Math.floor((fresh.payload.secondsSinceService || 0) / 60);
        const message =
          wait > 0
            ? `Una mesa lleva ${wait} min sin atención. Abre Notificaciones para ver su ficha.`
            : 'Una mesa necesita atención. Abre Notificaciones para ver su ficha.';
        setToast(message, 'warning');
        if (
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        )
          try {
            new Notification('Zomak · Mesa sin atender', { body: message });
          } catch {
            // Some browsers allow notifications only through a service worker.
          }
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setAlertSnapshot((previous) => ({
          session,
          base,
          events:
            previous?.session === session && previous.base === base
              ? previous.events
              : undefined,
          error: errorMessage(error),
        }));
      }
    };
    let pending = false;
    // Mientras se pulsa un botón no se recarga: el contenido podría moverse
    // entre mousedown y mouseup y el clic se perdería.
    let pointerDown = false;
    const flush = () => {
      if (
        !active ||
        !pending ||
        pointerDown ||
        document.visibilityState !== 'visible'
      )
        return;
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
    const onPointerDown = () => {
      pointerDown = true;
    };
    const onPointerUp = () => {
      pointerDown = false;
      // El clic se despacha después de pointerup; recarga cuando ya ocurrió.
      window.setTimeout(flush, 0);
    };
    const pendingTimer = window.setInterval(flush, 500);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerUp, true);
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
          void loadAlerts();
          pending = true;
          flush();
          return;
        }
        // El estado de mesas llega cada análisis; su panel ya lo consulta solo.
        if (result.entity === 'tables-state') return;
        if (result.entity === 'vision-events' || result.entity === 'vision')
          void loadAlerts(result.entity === 'vision-events');
        if (String(result.entity).startsWith('vision')) {
          setToast('Se actualizaron los registros de visión.', 'info');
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
    reloadAlerts.current = () => void loadAlerts();
    void loadAlerts();
    connect();
    return () => {
      active = false;
      reloadAlerts.current = null;
      alertRequest?.abort();
      clearTimeout(timer);
      window.clearInterval(pendingTimer);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerUp, true);
      document.removeEventListener('visibilitychange', flush);
      ws?.close();
    };
  }, [session, rid, offline, api, base, setToast]);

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
    const timer = setTimeout(() => setFeedback(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function login(values: Record<string, FormDataEntryValue>) {
    setBusy(true);
    setError('');
    try {
      const next = await api.post<Session>('/api/auth/login', values);
      await initialize(next);
    } catch (error) {
      setError(
        error instanceof ApiError && error.status === 401
          ? 'El correo o la contraseña no coinciden. Revisa ambos campos e inténtalo de nuevo.'
          : errorMessage(error),
      );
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
  /** Sube una foto (portada o platillo) y devuelve la URL para `imageUrl`. */
  async function uploadPhoto(photo: Blob) {
    if (offline) throw new Error('Esta acción requiere conexión con la API');
    const { url } = await api.request<{ url: string }>(base + '/images', {
      method: 'POST',
      body: photo,
      headers: { 'content-type': photo.type },
    });
    return url;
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
    alerts,
    offline,
    connection,
    loading:
      tab === 'dashboard'
        ? false
        : tab === 'alerts'
          ? !alerts?.events && !alerts?.error && !offline
          : loading,
    busy,
    error: error || loadError,
    operationError: error,
    loadError,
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
    refreshAlerts: () => reloadAlerts.current?.(),
    login,
    logout,
    run,
    mutate,
    uploadPhoto,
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
      setToast(
        typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
          ? 'Sonido y notificaciones del navegador activados.'
          : 'Sonido activado para las alertas de atención.',
      );
    },
  };
}
export type Workspace = ReturnType<typeof useWorkspace>;
