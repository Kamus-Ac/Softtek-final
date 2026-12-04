'use client';
import { useEffect, useRef } from 'react';
import { paintServiceGlyph } from '../service-glyph';
import { signalPalette } from '../service-signals';
function Glyph({ kind, label }: { kind: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) paintServiceGlyph(ctx, kind, signalPalette[kind]);
  }, [kind]);
  return (
    <canvas ref={ref} width={192} height={208} role="img" aria-label={label} />
  );
}
export function ServiceVisualLegend() {
  return (
    <div className="service-visual-legend" aria-label="Guía visual de acciones">
      {(
        [
          ['welcome', 'Tomar pedido'],
          ['pending', 'Esperando comida'],
          ['ready', 'Llevar pedido'],
          ['clearing', 'Recoger platos'],
          ['dining', 'Comiendo · observado'],
          ['finishing', 'Terminando · observado'],
          ['bill', 'Revisar cuenta'],
        ] as const
      ).map(([kind, label]) => (
        <span key={kind}>
          <Glyph kind={kind} label={label} />
          <span>{label}</span>
        </span>
      ))}
    </div>
  );
}
