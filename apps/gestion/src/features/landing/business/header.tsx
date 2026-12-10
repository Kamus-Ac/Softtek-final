import Image from 'next/image';
import Link from 'next/link';
import brandDark from '@/assets/brand-dark.svg';

/** Encabezado de la landing: «Log in» abre el acceso con credenciales y
 *  «Begin» desliza hasta las soluciones (visión IA, gestión y plataforma). */
function Header({ loginHref }: { loginHref: string }) {
  return (
    <header className="App-header">
      <Link
        href="/"
        className="flex flex-row items-end justify-start"
        aria-label="Zomak System, inicio"
      >
        <Image src={brandDark} alt="" className="header-brand" />
        <span className="pb-0.5 text-sm font-light tracking-wider text-white">
          SYSTEM
        </span>
      </Link>

      <nav className="flex gap-2 md:gap-4" aria-label="Accesos">
        <Link
          href={loginHref}
          className="secondary-button w-20 md:w-30 lg:w-34"
        >
          Log in
        </Link>
        <a
          href="#soluciones"
          className="accent-button w-20 md:w-30 lg:w-34"
          onClick={(event) => {
            const target = document.getElementById('soluciones');
            if (!target) return;
            event.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        >
          Begin
        </a>
      </nav>
    </header>
  );
}

export default Header;
