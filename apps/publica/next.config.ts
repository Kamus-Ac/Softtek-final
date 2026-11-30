import type { NextConfig } from 'next';

const config: NextConfig = {
  agentRules: false,
  logging: { incomingRequests: false },
  turbopack: { root: import.meta.dirname },
  experimental: { cpus: 2 },
};
export default config;
