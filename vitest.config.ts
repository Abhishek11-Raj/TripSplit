import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import path from 'node:path';

export default defineConfig(({ mode }) => {
  // Load .env.local (and other Vite env files) so the integration suites can
  // opt in when public Supabase credentials are present. Restrict to
  // NEXT_PUBLIC_ vars so no secrets are exposed to the test process.
  const env = loadEnv(mode, process.cwd(), 'NEXT_PUBLIC_');
  for (const [key, value] of Object.entries(env)) {
    if (!process.env[key]) process.env[key] = value;
  }

  return {
    test: { include: ['tests/**/*.test.ts'], env },
    resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  };
});
