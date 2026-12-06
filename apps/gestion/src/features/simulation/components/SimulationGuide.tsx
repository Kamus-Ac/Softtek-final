'use client';
import { useEffect, useRef } from 'react';
import recorrido from '../../../../simulation/recorrido.json';
import { tabsFor } from '@/config/navigation';
import type { Tab } from '@/types/domain';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';

export const simulationEnabled =
  process.env.ZOMAK_FIXTURE_PROFILE === 'simulation';

export function SimulationGuide({ c }: { c?: Workspace }) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (details.current) details.current.open = false;
  }, [c?.tab, c?.rid]);
  if (!simulationEnabled) return null;
  const allowed = c?.session
    ? tabsFor(c.session.user.role).map(([tab]) => tab)
    : [];
  return (
    <aside className="simulation-guide" aria-label="Entorno de simulación">
      <strong>SIMULACIÓN · Datos ficticios</strong>
      <p>{recorrido.introduction}</p>
      <details ref={details}>
        <summary>{recorrido.title}</summary>
        <p>
          Contraseña de prueba: {process.env.ZOMAK_FIXTURE_LOGIN_HINT}. No usar
          estas cuentas fuera de la simulación.
        </p>
        <p>
          Gerencia: admin@simulation.test · Mesero: mesero@simulation.test ·
          Cocina: cocina@simulation.test · Cliente (Pública):
          cliente@simulation.test
        </p>
        <ol>
          {recorrido.steps.map((step) => (
            <li key={step.tab}>
              <strong>{step.title}</strong>
              <p>{step.text}</p>
              {c && allowed.includes(step.tab as Tab) && (
                <button
                  className="secondary"
                  onClick={() => c.navigate(step.tab as Tab)}
                >
                  Abrir {step.title}
                </button>
              )}
            </li>
          ))}
        </ol>
        <p className="note">{recorrido.pending}</p>
        <p>
          Para repetir desde datos nuevos: detén la simulación y ejecuta npm run
          simulation -- --fresh. La base anterior se conserva; el arranque
          normal sin --fresh usa su propia base persistente.
        </p>
      </details>
    </aside>
  );
}
