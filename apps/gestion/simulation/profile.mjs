import { resolve } from 'node:path';

export const simulationPorts = { api: 3151, gestion: 5184, publica: 5185 };
export const simulationQaPorts = { api: 13151, gestion: 15184, publica: 15185 };

export function simulationEnvironment(
  root,
  filename,
  inherited = process.env,
  qa = false,
) {
  if (!/^gestion-simulation(?:-[a-f0-9-]+)?\.sqlite$/.test(filename))
    throw new Error('Nombre de base de simulación inválido');
  const ports = qa ? simulationQaPorts : simulationPorts;
  return {
    ...inherited,
    ENVIRONMENT: 'development',
    DATABASE_URL:
      'sqlite:///' +
      resolve(root, 'services/data', filename).replaceAll('\\', '/'),
    INITIALIZE_TEST_DATABASE: 'false',
    RESTAURANT_E2E: '0',
    RESTAURANT_SIMULATION: '1',
    RESTAURANT_SIMULATION_QA: qa ? '1' : '0',
    NEXT_PUBLIC_SIMULATION: '1',
    CORS_ORIGINS: JSON.stringify([
      'http://127.0.0.1:' + ports.gestion,
      'http://127.0.0.1:' + ports.publica,
    ]),
    NEXT_PUBLIC_BETA_API: 'http://127.0.0.1:' + ports.api,
    BETA_API_URL: 'http://127.0.0.1:' + ports.api,
    NEXT_PUBLIC_GESTION_ORIGIN: 'http://127.0.0.1:' + ports.gestion,
    NEXT_PUBLIC_PUBLIC_ORIGIN: 'http://127.0.0.1:' + ports.publica,
    PUBLIC_ORIGIN: 'http://127.0.0.1:' + ports.publica,
  };
}
