import { useState } from 'react';
import { ArrowUpRight, Copy, Mail } from 'lucide-react';
import { Panel } from '@/components/ui/Controls';
import { labels, tabsFor } from '@/config/navigation';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { Tab } from '@/types/domain';

const questions: {
  question: string;
  answer: string;
  tab: Tab;
  action: string;
}[] = [
  {
    question: '¿Cómo registro una reserva?',
    answer:
      'Selecciona el día en el calendario, pulsa + Reserva y consulta las mesas disponibles para el horario y número de personas.',
    tab: 'reservations',
    action: 'Ir a Reservas',
  },
  {
    question: '¿Dónde reviso un pedido?',
    answer:
      'En Pedidos puedes consultar el estado y el detalle de cada cuenta. En Cocina se preparan y actualizan los tickets.',
    tab: 'orders',
    action: 'Ir a Pedidos',
  },
  {
    question: '¿Dónde consulto las ventas del día?',
    answer:
      'Abre el corte de caja en Reportes y selecciona una fecha para consultar las ventas y los cobros por método.',
    tab: 'reports',
    action: 'Ir a Reportes',
  },
];

export function HelpSettings({ c }: { c: Workspace }) {
  const user = c.session!.user;
  const tabs = tabsFor(user.role);
  const email = process.env.NEXT_PUBLIC_ZOMAK_SUPPORT_EMAIL?.trim();
  const [copyStatus, setCopyStatus] = useState('');
  const [report, setReport] = useState(() =>
    [
      'Incidencia en Zomak Gestión',
      'Restaurante: ' + (c.restaurant?.name ?? 'Sin selección'),
      'Rol: ' + labels[user.role],
      'Sección:',
      '¿Qué sucedió?',
      '¿Cómo se reproduce?',
    ].join('\n'),
  );

  return (
    <>
      <Panel title="Ayuda">
        <div className="grid gap-2">
          {questions
            .filter(({ tab }) => tabs.some(([id]) => id === tab))
            .map(({ question, answer, tab, action }) => (
              <details key={tab} className="rounded-xl bg-subtle p-4">
                <summary className="cursor-pointer text-sm font-medium">
                  {question}
                </summary>
                <p className="mt-3 mb-2 text-sm leading-relaxed text-muted">
                  {answer}
                </p>
                <button
                  type="button"
                  className="header-control bg-panel"
                  onClick={() => c.navigate(tab)}
                >
                  {action}
                </button>
              </details>
            ))}
        </div>
      </Panel>
      <Panel title="Soporte">
        <p className="mt-0 text-sm leading-relaxed text-muted">
          {email
            ? 'Describe el problema y los pasos para reproducirlo al contactar a soporte.'
            : 'Completa el resumen y compártelo con la persona que administra tu cuenta.'}
        </p>
        <textarea
          aria-label="Resumen de la incidencia"
          value={report}
          onChange={(event) => {
            setReport(event.target.value);
            setCopyStatus('');
          }}
          rows={6}
          className="block w-full resize-y font-sans text-sm"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="header-control"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(report);
                setCopyStatus('Resumen copiado.');
              } catch {
                setCopyStatus('Selecciona el texto del resumen para copiarlo.');
              }
            }}
          >
            <Copy className="size-4" aria-hidden="true" /> Copiar resumen
          </button>
          {email && (
            <a
              className="header-control header-primary"
              href={
                'mailto:' +
                email +
                '?subject=' +
                encodeURIComponent('Incidencia en Zomak Gestión') +
                '&body=' +
                encodeURIComponent(report)
              }
            >
              <Mail className="size-4" aria-hidden="true" /> Contactar a soporte
            </a>
          )}
        </div>
        {copyStatus && (
          <p role="status" className="mb-0 text-sm text-muted">
            {copyStatus}
          </p>
        )}
      </Panel>
    </>
  );
}

export function LegalSettings() {
  const documents = [
    { label: 'Términos de uso', url: process.env.NEXT_PUBLIC_ZOMAK_TERMS_URL },
    {
      label: 'Aviso de privacidad',
      url: process.env.NEXT_PUBLIC_ZOMAK_PRIVACY_URL,
    },
  ];
  return (
    <Panel title="Términos y privacidad">
      <div className="grid gap-2">
        {documents.map(({ label, url }) => {
          const link = URL.parse(url?.trim() ?? '');
          return (
            <section
              key={label}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-subtle p-4"
            >
              <h3 className="m-0 text-sm font-semibold">{label}</h3>
              {link &&
              (link.protocol === 'https:' || link.protocol === 'http:') ? (
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="header-control bg-panel"
                >
                  Abrir documento{' '}
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                  <span className="sr-only"> {label} (abre otra pestaña)</span>
                </a>
              ) : (
                <p className="m-0 text-sm text-muted">
                  Solicita el documento vigente a la persona que administra tu
                  cuenta.
                </p>
              )}
            </section>
          );
        })}
      </div>
    </Panel>
  );
}
