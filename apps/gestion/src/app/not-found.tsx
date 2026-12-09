import Link from 'next/link';
import { Notice } from '@/components/ui/Feedback';

export default function WorkspaceNotFound() {
  return (
    <main className="login-shell">
      <section className="login-card">
        <Notice
          title="Esta dirección no corresponde a una sección de Gestión"
          tone="info"
        >
          Vuelve a Gestión y elige la sección que necesitas desde el menú.
        </Notice>
        <Link className="header-control header-primary" href="/">
          Volver a Gestión
        </Link>
      </section>
    </main>
  );
}
