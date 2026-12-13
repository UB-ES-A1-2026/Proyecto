// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * US-11.02 Ver los alquileres y el dinero movido en el Resumen (issue #81) · tests e2e de la tarea #644
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado.
 *
 * Solo lee: otros specs crean o cambian reservas, así que las cifras se comparan con
 * `GET /api/admin/resumen` en el momento del test, no con números fijos. Que la API cuente bien
 * (pagadas, en curso y finalizadas; sin canceladas; solo el alquiler) lo prueba
 * `backend/tests/api/adminSummary.test.ts` contra la BD.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
type User = typeof ADMIN;
type Summary = { rentals: number; rentalsInProgress: number; rentalVolume: string };

const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });

async function login(page: Page, user: User) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

async function apiToken(request: APIRequestContext, user: User): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

async function summaryFromApi(request: APIRequestContext): Promise<Summary> {
  const response = await request.get(`${API_URL}/admin/resumen`, {
    headers: { Authorization: `Bearer ${await apiToken(request, ADMIN)}` },
  });
  expect(response.status()).toBe(200);
  return response.json();
}

// Entra al Resumen como lo hace el admin: al iniciar sesión va directo al panel, que se abre en
// «Resumen».
async function openSummary(page: Page) {
  await login(page, ADMIN);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(
    page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Resumen' }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 1, name: 'Resumen' })).toBeVisible();
}

// La tarjeta de una cifra: su etiqueta exacta, su número y su pista.
function metric(page: Page, label: string): Locator {
  return page.locator('.admin-metric').filter({ has: page.getByText(label, { exact: true }) });
}

// Las tarjetas entran una a una con «fade-up» (.stagger), que las mueve en vertical: se mide cuando
// han terminado. Las animaciones infinitas (el «shimmer» de carga) no acaban nunca y se dejan fuera.
async function waitForAnimations(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished),
    ),
  );
}

async function expectMetric(page: Page, label: string, value: string, hint: string) {
  const card = metric(page, label);
  await expect(card).toHaveCount(1);
  await expect(card.locator('.admin-metric-value')).toHaveText(value);
  await expect(card.getByText(hint, { exact: true })).toBeVisible();
  await expect(card).toHaveAttribute('aria-busy', 'false');
}

test.describe('US-11.02 Ver los alquileres y el dinero movido en el Resumen', () => {
  // Criterios 1 y 2
  test('[CP-RES-01] el Resumen muestra las tres cifras y cuadran con la API', async ({
    page,
    request,
  }) => {
    await openSummary(page);
    const summary = await summaryFromApi(request);

    await expectMetric(page, 'Alquileres', String(summary.rentals), 'Desde el inicio');
    await expectMetric(
      page,
      'Alquileres en curso',
      String(summary.rentalsInProgress),
      'Ahora mismo',
    );
    await expectMetric(
      page,
      'Volumen alquilado',
      euros.format(Number(summary.rentalVolume)),
      'Sin entregas ni fianzas',
    );
    // Con el seed hay alquileres y uno al menos en curso: las cifras no salen a cero.
    expect(summary.rentals).toBeGreaterThan(0);
    expect(summary.rentalsInProgress).toBeGreaterThan(0);
    expect(summary.rentalsInProgress).toBeLessThanOrEqual(summary.rentals);
    expect(Number(summary.rentalVolume)).toBeGreaterThan(0);
  });

  // Criterio 1: van debajo de las de siempre, y solo las de siempre son enlaces
  test('[CP-RES-02] las tres cifras nuevas van detrás de las de siempre y no son enlaces', async ({
    page,
  }) => {
    await openSummary(page);

    await expect(page.locator('.admin-metric .admin-metric-label')).toHaveText([
      'Objetos publicados',
      'Riders activos',
      'Solicitudes pendientes',
      'Alquileres',
      'Alquileres en curso',
      'Volumen alquilado',
    ]);
    for (const label of ['Alquileres', 'Alquileres en curso', 'Volumen alquilado']) {
      await expect(page.getByRole('link').filter({ hasText: label })).toHaveCount(0);
    }
    await expect(page.getByRole('link').filter({ hasText: 'Objetos publicados' })).toHaveCount(1);
  });

  // Criterio 3
  test.describe('en el móvil (390 × 844)', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('[CP-RES-03] las cifras se ven enteras, una debajo de otra, sin desplazar en horizontal', async ({
      page,
      request,
    }) => {
      await openSummary(page);
      const summary = await summaryFromApi(request);
      await expectMetric(
        page,
        'Volumen alquilado',
        euros.format(Number(summary.rentalVolume)),
        'Sin entregas ni fianzas',
      );

      await waitForAnimations(page);
      const boxes = [];
      for (const label of ['Alquileres', 'Alquileres en curso', 'Volumen alquilado']) {
        const card = metric(page, label);
        await card.scrollIntoViewIfNeeded();
        await expect(card).toBeInViewport();
        // Posición en la página, no en la pantalla: al desplazar cambia la de la pantalla.
        boxes.push(
          await card.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return { y: rect.top + window.scrollY, height: rect.height, width: rect.width };
          }),
        );
        // La cifra cabe en su tarjeta.
        expect(
          await card
            .locator('.admin-metric-value')
            .evaluate((value) => value.scrollWidth <= value.clientWidth),
        ).toBe(true);
      }
      // Una columna: cada tarjeta empieza debajo de la anterior y todas tienen el mismo ancho.
      expect(boxes[1].y).toBeGreaterThanOrEqual(boxes[0].y + boxes[0].height);
      expect(boxes[2].y).toBeGreaterThanOrEqual(boxes[1].y + boxes[1].height);
      expect(Math.round(boxes[1].width)).toBe(Math.round(boxes[0].width));
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      ).toBe(false);
    });
  });

  // Error: falla la carga (simulado)
  test('[CP-RES-04] si la API falla, las tres cifras muestran «—» y el resto del Resumen sigue', async ({
    page,
  }) => {
    await page.route('**/api/admin/resumen', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Error interno del servidor' }),
      }),
    );

    await openSummary(page);

    await expectMetric(page, 'Alquileres', '—', 'No se han podido contar');
    await expectMetric(page, 'Alquileres en curso', '—', 'No se han podido contar');
    await expectMetric(page, 'Volumen alquilado', '—', 'No se ha podido calcular');
    // La sesión sigue abierta y las cifras de siempre se ven.
    await expect(metric(page, 'Objetos publicados').locator('.admin-metric-value')).toHaveText(
      /^\d+$/,
    );
    await expect(page.getByRole('navigation', { name: 'Administración' })).toBeVisible();
  });

  // Error: solo el admin
  test('[CP-RES-05] solo el admin ve las cifras: un usuario vuelve al inicio y la API responde 403', async ({
    page,
    request,
  }) => {
    await login(page, ANA);
    await expect(page.getByRole('link', { name: 'Panel' })).toHaveCount(0);
    await page.goto('/admin');
    await expect(page).toHaveURL('/');

    const forbidden = await request.get(`${API_URL}/admin/resumen`, {
      headers: { Authorization: `Bearer ${await apiToken(request, ANA)}` },
    });
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: 'Solo un admin puede ver el resumen del panel.',
    });
    expect((await request.get(`${API_URL}/admin/resumen`)).status()).toBe(401);
  });

  // Error: sin alquileres (simulado: el seed siempre tiene)
  test('[CP-RES-06] sin alquileres, las tres cifras muestran 0', async ({ page }) => {
    await page.route('**/api/admin/resumen', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ rentals: 0, rentalsInProgress: 0, rentalVolume: '0.00' }),
      }),
    );

    await openSummary(page);

    await expectMetric(page, 'Alquileres', '0', 'Desde el inicio');
    await expectMetric(page, 'Alquileres en curso', '0', 'Ahora mismo');
    await expectMetric(page, 'Volumen alquilado', euros.format(0), 'Sin entregas ni fianzas');
  });

  // Criterio 3, en el escritorio: tres columnas, debajo de las cifras de siempre
  test.describe('en el escritorio (1280 × 800)', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('[CP-RES-07] las tres cifras van en una fila de tres columnas, debajo de «Objetos publicados»', async ({
      page,
    }) => {
      await openSummary(page);
      await expect(metric(page, 'Volumen alquilado')).toHaveAttribute('aria-busy', 'false');
      await waitForAnimations(page);

      const box = (label: string) =>
        metric(page, label).evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return { x: rect.left, y: rect.top + window.scrollY, height: rect.height };
        });
      const published = await box('Objetos publicados');
      const rentals = await box('Alquileres');
      const inProgress = await box('Alquileres en curso');
      const volume = await box('Volumen alquilado');

      // «Alquileres» empieza debajo de «Objetos publicados», alineada con ella.
      expect(rentals.y).toBeGreaterThanOrEqual(published.y + published.height);
      expect(Math.round(rentals.x)).toBe(Math.round(published.x));
      // Las tres en la misma fila, de izquierda a derecha.
      expect(Math.round(inProgress.y)).toBe(Math.round(rentals.y));
      expect(Math.round(volume.y)).toBe(Math.round(rentals.y));
      expect(inProgress.x).toBeGreaterThan(rentals.x);
      expect(volume.x).toBeGreaterThan(inProgress.x);
    });
  });
});
