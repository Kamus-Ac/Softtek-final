import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const config: NextConfig = {
  agentRules: false,
  distDir:
    process.env.RESTAURANT_SIMULATION_QA === '1'
      ? '.next-simulation-qa'
      : process.env.RESTAURANT_SIMULATION === '1'
        ? '.next-simulation'
        : process.env.RESTAURANT_E2E === '1'
          ? '.next-e2e'
          : '.next',
  logging: { incomingRequests: false },
  turbopack: { root: resolve(import.meta.dirname, '../..') },
  experimental: { cpus: 2 },
};
export default config;
