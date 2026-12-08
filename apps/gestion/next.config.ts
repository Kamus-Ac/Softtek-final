import type { NextConfig } from 'next';
import { randomUUID } from 'node:crypto';

if (process.env.VERCEL) {
  for (const name of ['NEXT_PUBLIC_BETA_API', 'NEXT_PUBLIC_PUBLIC_ORIGIN']) {
    const url = URL.parse(process.env[name] ?? '');
    if (url?.protocol !== 'https:' || url.origin !== process.env[name])
      throw new Error(
        `Configura ${name} como origen HTTPS sin ruta ni barra final.`,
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
    ZOMAK_SW_VERSION: process.env.VERCEL_DEPLOYMENT_ID || randomUUID(),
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
  turbopack: { root: import.meta.dirname },
  // La guía local abre Gestión en 127.0.0.1:5174; sin esto Next bloquea su HMR.
  allowedDevOrigins: ['127.0.0.1'],
  experimental: { cpus: 2 },
};
export default config;
