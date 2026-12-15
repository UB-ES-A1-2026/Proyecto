// Tarea #759 (TR-11): informe HTML y aviso de tests inestables en el CI. Generado con asistencia de IA – revisado por Alex Matos, 14/12/2026
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  // Un test cada vez: en paralelo, los servidores de desarrollo no aguantan y fallan por timeout
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // En el CI, anotaciones en GitHub, el informe HTML (que se sube siempre, también si todo pasa con
  // reintentos) y un aviso por cada test que solo pasa al reintentar (#759); en local, salida en la
  // terminal y el informe HTML sin abrir el servidor
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }], ['./reporters/flaky.ts']]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    // Frontend de Vite en local (`npm run dev` en frontend/)
    baseURL: process.env.BASE_URL ?? 'http://localhost:5173',
    // En el CI, traza de todo test que falla, también los que no se reintentan (los de «cambia la BD»,
    // con retries: 0): sin ella, un fallo así no deja nada con que averiguar la causa (#759)
    trace: process.env.CI ? 'retain-on-failure' : 'on-first-retry',
    // Sin animaciones (#867): con `scroll-behavior: smooth` y la animación al desplegar una tarjeta,
    // Playwright hace el click en las coordenadas de antes del desplazamiento y cae en otro sitio.
    // La app ya respeta `prefers-reduced-motion` (scroll automático y sin transiciones).
    // Generado con asistencia de IA – pendiente de revisar por Kai, 15/12/2026.
    reducedMotion: 'reduce',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
