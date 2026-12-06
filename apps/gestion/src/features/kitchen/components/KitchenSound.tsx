'use client';
import { useEffect, useRef, useState } from 'react';
import type { Order } from '@/types/domain';

function counts(orders: Order[]) {
  return new Map(
    orders
      .filter((order) => !['paid', 'cancelled'].includes(order.status))
      .map((order) => [
        order.id,
        order.production?.ready ?? (order.status === 'ready' ? 1 : 0),
      ]),
  );
}
export function KitchenSound({
  orders,
  paused,
}: {
  orders: Order[] | undefined;
  paused: boolean;
}) {
  const [enabled, setEnabled] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const audio = useRef<{ context: AudioContext | null; active: boolean }>({
    context: null,
    active: true,
  });
  const seen = useRef(new Map<string, number>());
  useEffect(() => {
    const resource = audio.current;
    resource.active = true;
    return () => {
      resource.active = false;
      void resource.context?.close().catch(() => undefined);
      resource.context = null;
    };
  }, []);
  useEffect(() => {
    if (!enabled || paused || !orders) return;
    const next = counts(orders);
    const added = [...next].some(
      ([id, ready]) => ready > (seen.current.get(id) ?? 0),
    );
    seen.current = next;
    const context = audio.current.context;
    if (!added || !context || context.state !== 'running') return;
    void Promise.resolve()
      .then(() => {
        if (!audio.current.active || context.state !== 'running') return;
        const oscillator = context.createOscillator(),
          gain = context.createGain();
        gain.gain.value = 0.06;
        oscillator.frequency.value = 880;
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.onended = () => {
          oscillator.disconnect();
          gain.disconnect();
        };
        oscillator.start();
        oscillator.stop(context.currentTime + 0.15);
      })
      .catch(() => {
        if (audio.current.active) {
          setEnabled(false);
          setError('El navegador detuvo el aviso. Puedes activarlo de nuevo.');
        }
      });
  }, [orders, enabled, paused]);
  return (
    <div className="kitchen-sound">
      <button
        type="button"
        disabled={busy || (!enabled && paused)}
        onClick={() => {
          const resource = audio.current;
          setError('');
          if (enabled) {
            setEnabled(false);
            void resource.context?.suspend().catch(() => {});
            return;
          }
          if (typeof window.AudioContext !== 'function') {
            setError('Sonido no disponible en este navegador');
            return;
          }
          setBusy(true);
          try {
            resource.context =
              resource.context && resource.context.state !== 'closed'
                ? resource.context
                : new AudioContext();
          } catch {
            setBusy(false);
            setError('No se pudo activar el sonido');
            return;
          }
          seen.current = counts(orders || []);
          void resource.context
            .resume()
            .then(() => {
              if (resource.active) setEnabled(true);
            })
            .catch(() => {
              if (resource.active) setError('No se pudo activar el sonido');
            })
            .finally(() => {
              if (resource.active) setBusy(false);
            });
        }}
      >
        {busy
          ? 'Activando avisos…'
          : enabled
            ? 'Silenciar avisos de Cocina'
            : 'Activar avisos de Cocina'}
      </button>
      <small>
        Solo avisa cuando aumentan las preparaciones listas. Se desactiva al
        salir de Cocina.
      </small>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
