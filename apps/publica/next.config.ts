import type { NextConfig } from 'next';
import { resolve } from 'node:path';

if (process.env.VERCEL) {
  for (const name of [
    'NEXT_PUBLIC_BETA_API',
    'BETA_API_URL',
    'PUBLIC_ORIGIN',
    'NEXT_PUBLIC_GESTION_ORIGIN',
  ]) {
    const url = URL.parse(process.env[name] ?? '');
    // Gestión se ejecuta en el equipo de cada restaurante: su enlace puede ser loopback HTTP.
    const localGestion =
      name === 'NEXT_PUBLIC_GESTION_ORIGIN' &&
      url?.protocol === 'http:' &&
      ['127.0.0.1', 'localhost'].includes(url.hostname);
    if (
      (url?.protocol !== 'https:' && !localGestion) ||
      url?.origin !== process.env[name]
    )
      throw new Error(
        name === 'NEXT_PUBLIC_GESTION_ORIGIN'
          ? `Configura ${name} como origen HTTPS o http://127.0.0.1:PUERTO sin ruta ni barra final.`
          : `Configura ${name} como origen HTTPS sin ruta ni barra final.`,
      );
  }
}

const fixtureProfile = process.env.VERCEL
  ? ''
  : process.env.RESTAURANT_SIMULATION === '1'
    ? 'simulation'
    : process.env.RESTAURANT_E2E === '1' ||
        process.env.NODE_ENV === 'development'
      ? 'demo'
      : '';

const config: NextConfig = {
  agentRules: false,
  env: {
    ZOMAK_FIXTURE_PROFILE: fixtureProfile,
    // Build-time values for disposable local fixtures only.
    ZOMAK_FIXTURE_LOGIN_HINT:
      fixtureProfile === 'simulation'
        ? 'simula1234'
        : fixtureProfile === 'demo'
          ? 'demo1234'
          : '',
  },
  distDir:
    process.env.RESTAURANT_SIMULATION_QA === '1'
      ? '.next-simulation-qa'
      : process.env.RESTAURANT_SIMULATION === '1'
        ? '.next-simulation'
        : process.env.RESTAURANT_E2E === '1'
          ? '.next-e2e'
          : '.next',
  logging: { incomingRequests: false },
  // La landing de negocios vive ahora en Gestión (su portada antes de entrar).
  async redirects() {
    return [
      {
        source: '/business/:path*',
        destination:
          process.env.NEXT_PUBLIC_GESTION_ORIGIN || 'http://127.0.0.1:5174',
        permanent: false,
      },
    ];
  },
  // Fotos subidas desde Gestión (portadas y platillos): se guardan en la API
  // y se sirven como /media/… desde esta web, igual que /platillos/….
  async rewrites() {
    return [
      {
        source: '/media/:path*',
        destination:
          (process.env.BETA_API_URL || 'http://127.0.0.1:3150') +
          '/media/:path*',
      },
    ];
  },
  async headers() {
    return ['/reserva/:id', '/cuenta'].map((source) => ({
      source,
      headers: [
        { key: 'Cache-Control', value: 'private, no-store' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    }));
  },
  turbopack: { root: resolve(import.meta.dirname, '../..') },
  experimental: { cpus: 2 },
};
export default config;
