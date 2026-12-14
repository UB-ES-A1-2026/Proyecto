import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  // Un test cada vez: en paralelo, los servidores de desarrollo no aguantan y fallan por timeout
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // En el CI, anotaciones en GitHub; en local, salida en la terminal y el informe HTML sin abrir el servidor
  reporter: process.env.CI ? 'github' : [['list'], ['html', { open: 'never' }]],
  use: {
    // Frontend de Vite en local (`npm run dev` en frontend/)
    baseURL: process.env.BASE_URL ?? 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // Este spec finaliza la raclette del seed, que usa también devolver-con-rider.spec.ts (y el
      // orden alfabético lo ejecutaría antes): va en el proyecto de después, que con un solo worker
      // se ejecuta cuando todo lo demás ha acabado.
      testIgnore: /devolucion-rider\.spec\.ts/,
    },
    {
      name: 'chromium-devolucion-rider',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /devolucion-rider\.spec\.ts/,
    },
  ],
});
