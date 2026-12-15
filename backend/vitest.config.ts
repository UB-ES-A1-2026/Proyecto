import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const testEnvironment = loadEnv('test', process.cwd(), '');
Object.assign(process.env, testEnvironment);
// Los tests nunca hablan con Stripe, aunque haya una clave en backend/.env (US-07.01, T10 #285).
process.env.STRIPE_SECRET_KEY = '';
// Ni envían correos de verdad (US-06.04, #472).
process.env.RESEND_API_KEY = '';
// Ni limitan los intentos de inicio de sesión y registro (bug #744): cada test inicia sesión desde la
// misma IP. Los tests del límite lo activan ellos (authRateLimit.test.ts).
process.env.AUTH_RATE_LIMIT_MAX ??= '0';
process.env.PORT ??= '3000';
process.env.CORS_ORIGINS ??= '';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    globalSetup: ['./tests/setup/globalSetup.ts'],
    // Cobertura (#272): solo con `npm run test:coverage`. Mínimos explicados en docs/testing.md.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts', 'src/types/**'],
      reporter: ['text-summary', 'json-summary', 'html'],
      // Valor medido el 5/11/2026 menos 2 puntos. Solo se suben, nunca se bajan.
      thresholds: { statements: 90, branches: 91, functions: 93, lines: 90 },
    },
  },
});
