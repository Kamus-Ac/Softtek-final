import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';
export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  globalIgnores([
    '.next/**',
    '.next-e2e/**',
    '.next-simulation/**',
    '.next-simulation-qa/**',
    'dist/**',
    'next-env.d.ts',
  ]),
]);
