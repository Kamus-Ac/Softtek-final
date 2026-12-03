import { resolve } from 'node:path';

export const simulationPorts = { api: 3151, gestion: 5184, publica: 5185 };

export function simulationEnvironment(root, filename, inherited = process.env) {
  if (!/^gestion-simulation(?:-[a-f0-9-]+)?\.sqlite$/.test(filename))
    throw new Error('Nombre de base de simulación inválido');
  return {
    ...inherited,
    ENVIRONMENT: 'development',
    DATABASE_URL:
      'sqlite:///' +
      resolve(root, 'services/data', filename).replaceAll('\\', '/'),
    INITIALIZE_TEST_DATABASE: 'false',
    RESTAURANT_E2E: '0',
    RESTAURANT_SIMULATION: '1',
    NEXT_PUBLIC_SIMULATION: '1',
    CORS_ORIGINS: JSON.stringify([
      'http://127.0.0.1:5184',
      'http://127.0.0.1:5185',
    ]),
    NEXT_PUBLIC_BETA_API: 'http://127.0.0.1:3151',
    BETA_API_URL: 'http://127.0.0.1:3151',
    NEXT_PUBLIC_GESTION_ORIGIN: 'http://127.0.0.1:5184',
    NEXT_PUBLIC_PUBLIC_ORIGIN: 'http://127.0.0.1:5185',
    PUBLIC_ORIGIN: 'http://127.0.0.1:5185',
  };
}
