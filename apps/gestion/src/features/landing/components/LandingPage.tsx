'use client';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Armchair,
  Bell,
  CalendarDays,
  ChartColumn,
  ChefHat,
  Globe,
  LayoutDashboard,
  ReceiptText,
  ScanEye,
} from 'lucide-react';

const collaborators = [
  ['regiomontacosdonchepo', 'Regiomontacos Don Chepo'],
  ['shakeshack', 'Shake Shack'],
  ['chilo', 'Chilo'],
  ['seabirdcoffee', 'Seabird Coffee'],
  ['rolandcoffeebar', 'Roland Coffee Bar'],
] as const;

const pillars = [
  {
    icon: ScanEye,
    title: 'Visión con IA',
    text: 'Las cámaras detectan mesas ocupadas o desatendidas y avisan al equipo para responder a tiempo.',
  },
  {
    icon: LayoutDashboard,
    title: 'Gestión centralizada',
    text: 'Mesas, pedidos, cocina y reservas en una sola plataforma, con cambios y alertas en tiempo real.',
  },
  {
    icon: Globe,
    title: 'Plataforma pública',
    text: 'Tu restaurante aparece en Zomak Go: los comensales consultan disponibilidad y reservan desde cualquier lugar.',
  },
];

const modules = [
  { icon: Armchair, label: 'Plano de mesas' },
  { icon: ReceiptText, label: 'Pedidos y cuentas' },
  { icon: ChefHat, label: 'Cocina y producción' },
  { icon: CalendarDays, label: 'Reservas' },
  { icon: ChartColumn, label: 'Reportes' },
  { icon: Bell, label: 'Alertas del servicio' },
];

export function LandingPage({
  loginHref,
  publicOrigin,
}: {
  loginHref: string;
  publicOrigin: string;
}) {
  return (
    <div className="landing">
      <header className="landing-header">
        <Image
          src="/zomak-white.svg"
          alt="Zomak"
          width={97}
          height={25}
          className="landing-logo"
          unoptimized
          priority
        />
        <nav aria-label="Accesos" className="landing-header-actions">
          <a
            className="landing-button landing-button-ghost"
            href={publicOrigin}
            target="_blank"
            rel="noopener"
          >
            Directorio público
          </a>
          <Link className="landing-button" href={loginHref}>
            Iniciar sesión
          </Link>
        </nav>
      </header>

      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-copy">
            <p className="landing-eyebrow">Zomak System · Gestión</p>
            <h1 id="landing-title">
              Un servicio optimizado para ti y tus clientes.
            </h1>
            <p>
              Coordina sala, cocina y reservas desde un mismo lugar, con la
              información de tu restaurante al día.
            </p>
            <div className="landing-hero-actions">
              <Link className="landing-button" href={loginHref}>
                Entrar a Gestión
                <ArrowRight aria-hidden="true" size={18} />
              </Link>
              <a
                className="landing-button landing-button-ghost"
                href="#funciones"
              >
                Conocer Zomak
              </a>
            </div>
          </div>
        </section>

        <section
          className="landing-collaborators"
          aria-labelledby="landing-collaborators-title"
        >
          <h2 id="landing-collaborators-title">
            Equipos que confían en nosotros
          </h2>
          <ul>
            {collaborators.map(([file, name]) => (
              <li key={file}>
                <Image
                  src={'/landing/' + file + '.webp'}
                  alt={name}
                  width={96}
                  height={96}
                  unoptimized
                />
              </li>
            ))}
          </ul>
        </section>

        <section
          id="funciones"
          className="landing-section"
          aria-labelledby="landing-features-title"
        >
          <h2 id="landing-features-title">Todo tu servicio, conectado</h2>
          <div className="landing-pillars">
            {pillars.map(({ icon: Icon, title, text }) => (
              <article key={title} className="landing-pillar">
                <span className="landing-pillar-icon">
                  <Icon aria-hidden="true" size={22} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
          <ul className="landing-modules" aria-label="Módulos de Gestión">
            {modules.map(({ icon: Icon, label }) => (
              <li key={label}>
                <Icon aria-hidden="true" size={18} />
                {label}
              </li>
            ))}
          </ul>
        </section>

        <section className="landing-cta" aria-labelledby="landing-cta-title">
          <h2 id="landing-cta-title">¿Listo para mejorar tu servicio?</h2>
          <p>
            Entra con la cuenta de tu restaurante para ver el plano, los pedidos
            y las reservas de hoy.
          </p>
          <Link className="landing-button" href={loginHref}>
            Iniciar sesión
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </section>
      </main>

      <footer className="landing-footer">
        <span>© {new Date().getFullYear()} Zomak</span>
        <a href={publicOrigin} target="_blank" rel="noopener">
          Zomak Go
        </a>
      </footer>
    </div>
  );
}
