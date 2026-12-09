'use client';

import Link from 'next/link';

import { Notice } from '@/components/ui/Feedback';

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <main className="login-shell">
      <section className="login-card">
        <Notice
          title="Gestión no pudo abrir esta vista"
          tone="error"
          action={{ label: 'Recuperar vista', onClick: reset }}
        >
          Intenta recuperar la vista. Si el problema continúa, vuelve al inicio
          de Gestión.
        </Notice>
        <Link className="header-control" href="/">
          Volver al inicio
        </Link>
      </section>
    </main>
  );
}
