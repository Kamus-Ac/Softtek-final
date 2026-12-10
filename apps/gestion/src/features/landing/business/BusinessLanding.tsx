'use client';
import '@fontsource-variable/dm-sans';
import './business-landing.css';

import Header from './header';
import Hero from './hero';
import Collaborators from './collaborators';
import InfoCards from './infocards';
import Benefits from './benefits';
import CallToAction from './calltoaction';

/** Landing de Zomak para negocios: es la portada de Gestión antes de iniciar sesión. */
export function BusinessLanding({ loginHref }: { loginHref: string }) {
  return (
    <div className="business-landing">
      <Header loginHref={loginHref} />

      <main>
        <Hero />
        <Collaborators />
        <InfoCards />
        <Benefits />
        <CallToAction />
      </main>
    </div>
  );
}
