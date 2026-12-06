import type { NextConfig } from 'next';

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
    process.env.RESTAURANT_SIMULATION === '1'
      ? '.next-simulation'
      : process.env.RESTAURANT_E2E === '1'
        ? '.next-e2e'
        : '.next',
  turbopack: { root: import.meta.dirname },
  experimental: { cpus: 2 },
};
export default config;
