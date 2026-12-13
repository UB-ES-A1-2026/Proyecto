// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * US-11.07 Ver los alquileres por semana en un gráfico (issue #596) · tests e2e de la tarea #699
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado.
 *
 * El gráfico cuenta los alquileres de toda la BD, así que ningún test espera cifras fijas: la web se
 * compara con la API en ese momento y los cambios se miden como diferencia antes/después. Cada
 * reserva se hace entre dos cuentas nuevas sobre un objeto propio con título único; al acabar se
 * cancelan las reservas y se retira el objeto. El seed no se toca y el spec se puede repetir.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const SUMMARY_PATH = `${API_URL}/admin/resumen/semanas`;
const TITLE = 'Alquileres por semana';
const NO_RENTALS = 'Todavía no hay alquileres.';
const LOAD_ERROR = 'No hemos podido cargar el gráfico.';

type Credentials = { email: string; password: string };
type Account = Credentials & { token: string };
type Week = { weekStart: string; rentals: number };

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function login(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  // El admin entra directamente en el panel, que no tiene «Mi perfil» en la cabecera.
  await expect(page).not.toHaveURL(/\/login$/);
}

async function apiToken(request: APIRequestContext, user: Credentials): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function newAccount(request: APIRequestContext): Promise<Account> {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = { username: `graf_${id}`, email: `graf${id}@rentit.test`, password: PASSWORD };
  const registered = await request.post(`${API_URL}/auth/register`, { data: user });
  expect(registered.status()).toBe(201);
  return { ...user, token: await apiToken(request, user) };
}

async function weeklyRentals(request: APIRequestContext, token: string): Promise<Week[]> {
  const response = await request.get(SUMMARY_PATH, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { weeks: Week[] }).weeks;
}

// «2026-11-30» → «30/11».
function shortDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number);
  return `${day}/${month}`;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function todayInSpain(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
}

// Objeto publicado de una cuenta nueva, con entrega en casa del propietario.
async function createItem(request: APIRequestContext, owner: Account): Promise<string> {
  const categories = await request.get(`${API_URL}/categorias`);
  expect(categories.status()).toBe(200);
  const body = await categories.json();
  const list: { id: string; name: string }[] = Array.isArray(body) ? body : body.categories;
  const response = await request.post(`${API_URL}/objetos`, {
    headers: auth(owner.token),
    data: {
      title: `Objeto gráfico e2e ${Date.now()}${Math.floor(Math.random() * 1000)}`,
      description: 'Objeto de prueba para el gráfico de alquileres por semana.',
      categoryId: list[0].id,
      dailyPrice: 5,
      deposit: 10,
      neighborhood: 'Sarrià',
      address: 'Carrer Major de Sarrià, 50, 1º 2ª',
      homeDelivery: true,
      riderDelivery: false,
      pickupPointDelivery: false,
      status: 'published',
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

// Solicitud de un día, pendiente de que el propietario responda.
async function requestRental(
  request: APIRequestContext,
  renter: Account,
  itemId: string,
  date: string,
): Promise<string> {
  const response = await request.post(`${API_URL}/reservas`, {
    headers: auth(renter.token),
    data: {
      itemId,
      startDate: date,
      endDate: date,
      deliveryMode: 'home',
      confirmationTokenId: 'ctoken_simulado',
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

// Al aceptar se cobra: la reserva queda pagada.
async function accept(request: APIRequestContext, owner: Account, reservationId: string) {
  const response = await request.post(`${API_URL}/reservas/${reservationId}/aceptar`, {
    headers: auth(owner.token),
  });
  expect(response.status(), await response.text()).toBe(200);
}

async function cancel(request: APIRequestContext, user: Account, reservationId: string) {
  return request.post(`${API_URL}/reservas/${reservationId}/cancelar`, {
    headers: auth(user.token),
  });
}

async function openSummary(page: Page) {
  await page.goto('/admin');
  await expect(panel(page)).toBeVisible();
}

function panel(page: Page) {
  return page.getByRole('region', { name: TITLE });
}

function chart(page: Page) {
  return panel(page).getByRole('img', { name: TITLE });
}

function values(page: Page) {
  return chart(page).locator('.weekly-chart-value');
}

async function mockSummary(page: Page, status: number, body: unknown) {
  await page.route('**/api/admin/resumen/semanas', (route) =>
    route.fulfill({ status, json: body }),
  );
}

test.describe('US-11.07 Ver los alquileres por semana en un gráfico', () => {
  test('criterio 1: el Resumen tiene «Alquileres por semana» con las últimas 8 semanas', async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, ADMIN);
    const weeks = await weeklyRentals(request, token);
    expect(weeks).toHaveLength(8);
    for (let index = 0; index < weeks.length; index += 1) {
      // Semanas seguidas, de lunes, y la última es la que incluye hoy.
      expect(new Date(`${weeks[index].weekStart}T00:00:00Z`).getUTCDay()).toBe(1);
      if (index > 0) expect(weeks[index].weekStart).toBe(addDays(weeks[index - 1].weekStart, 7));
    }
    expect(weeks[7].weekStart <= todayInSpain()).toBe(true);
    expect(addDays(weeks[7].weekStart, 6) >= todayInSpain()).toBe(true);

    await login(page, ADMIN);
    await page.goto('/');
    await page.getByRole('link', { name: 'Panel' }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await expect(panel(page).getByRole('heading', { level: 2, name: TITLE })).toBeVisible();
    const total = weeks.reduce((sum, week) => sum + week.rentals, 0);
    await expect(panel(page)).toContainText(`${total} en total`);
    await expect(chart(page).locator('.weekly-chart-label')).toHaveText(
      weeks.map((week) => shortDay(week.weekStart)),
    );
    await expect(values(page)).toHaveText(weeks.map((week) => String(week.rentals)));
  });

  test('criterio 2: cada cifra cuadra con las reservas de su semana', async ({ page, request }) => {
    const admin = await apiToken(request, ADMIN);
    const owner = await newAccount(request);
    const renter = await newAccount(request);
    const itemId = await createItem(request, owner);
    const created: string[] = [];
    const before = await weeklyRentals(request, admin);
    const current = before.map((week, index) => week.rentals + (index === 7 ? 1 : 0));
    const counts = async () => (await weeklyRentals(request, admin)).map((week) => week.rentals);
    const unchanged = before.map((week) => week.rentals);

    try {
      // Pendiente todavía no es un alquiler.
      const reservation = await requestRental(request, renter, itemId, todayInSpain());
      created.push(reservation);
      expect(await counts()).toEqual(unchanged);

      // Pagada: cuenta en la semana en que empieza y en ninguna otra.
      await accept(request, owner, reservation);
      expect(await counts()).toEqual(current);

      // Otra pagada que empieza la semana que viene no entra en el gráfico.
      const nextWeek = addDays(before[7].weekStart, 7);
      const later = await requestRental(request, renter, itemId, nextWeek);
      created.push(later);
      await accept(request, owner, later);
      expect(await counts()).toEqual(current);

      await login(page, ADMIN);
      await openSummary(page);
      await expect(values(page)).toHaveText(current.map(String));

      // Cancelada deja de contar, aunque se hubiera pagado.
      const cancelled = await cancel(request, owner, reservation);
      expect(cancelled.status(), await cancelled.text()).toBe(200);
      expect(await counts()).toEqual(unchanged);
      await page.reload();
      if (unchanged.some((count) => count > 0)) {
        await expect(values(page)).toHaveText(unchanged.map(String));
      } else {
        await expect(panel(page)).toContainText(NO_RENTALS);
      }
    } finally {
      for (const id of created) await cancel(request, owner, id);
      await request.post(`${API_URL}/admin/objetos/${itemId}/retirar`, {
        headers: auth(admin),
        data: { reason: 'other', details: 'Limpieza del e2e del gráfico semanal.' },
      });
    }
  });

  test('criterio 3: las cifras se leen sin color y sin pasar el ratón, también en el móvil', async ({
    page,
    request,
  }) => {
    // Cifras fijas (simuladas) para comprobar el texto, la descripción y la tabla.
    const weeks = [3, 0, 1, 7, 2, 0, 4, 5].map((rentals, index) => ({
      weekStart: addDays('2026-10-19', index * 7),
      rentals,
    }));
    await page.setViewportSize({ width: 375, height: 812 });
    await login(page, ADMIN);
    await mockSummary(page, 200, { weeks });
    await openSummary(page);

    await expect(values(page)).toHaveText(['3', '0', '1', '7', '2', '0', '4', '5']);
    for (const value of await values(page).all()) await expect(value).toBeVisible();
    await expect(chart(page)).toHaveAccessibleDescription(
      /22 alquileres en las últimas 8 semanas, del 19\/10 al 13\/12\. La semana con más es la del 9\/11, con 7 alquileres/,
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await panel(page).getByText('Ver las cifras en una tabla').click();
    const rows = panel(page).getByRole('table', { name: TITLE }).locator('tbody tr');
    await expect(rows).toHaveCount(8);
    await expect(rows.first().getByRole('rowheader')).toHaveText('Del 19/10 al 25/10');
    await expect(rows.last().getByRole('rowheader')).toHaveText('Del 7/12 al 13/12 (esta semana)');
    await expect(rows.getByRole('cell')).toHaveText(weeks.map((week) => String(week.rentals)));
  });

  test('criterio 4: sin alquileres se avisa en lugar de pintar el gráfico', async ({
    page,
    request,
  }) => {
    // La BD compartida siempre tiene alquileres: la respuesta vacía se simula.
    const token = await apiToken(request, ADMIN);
    const weeks = await weeklyRentals(request, token);
    await login(page, ADMIN);
    await mockSummary(page, 200, { weeks: weeks.map((week) => ({ ...week, rentals: 0 })) });
    await openSummary(page);

    await expect(panel(page).getByText(NO_RENTALS, { exact: true })).toBeVisible();
    await expect(panel(page).getByRole('img')).toHaveCount(0);
    await expect(panel(page).getByRole('table')).toHaveCount(0);
  });

  test('error: si la API falla, avisa en el panel y el resto del Resumen sigue', async ({
    page,
  }) => {
    await login(page, ADMIN);
    await mockSummary(page, 500, { error: 'Fallo simulado.' });
    await openSummary(page);

    await expect(panel(page).getByText(LOAD_ERROR, { exact: true })).toBeVisible();
    await expect(panel(page).getByRole('img')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.admin-metric').first()).toBeVisible();
  });

  test('solo el admin ve el gráfico', async ({ page, request }) => {
    const anonymous = await request.get(SUMMARY_PATH);
    expect(anonymous.status()).toBe(401);

    const user = await newAccount(request);
    const forbidden = await request.get(SUMMARY_PATH, { headers: auth(user.token) });
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).not.toHaveProperty('weeks');

    await login(page, user);
    await expect(page.getByRole('link', { name: 'Panel' })).toHaveCount(0);
    await page.goto('/admin');
    await expect(page).not.toHaveURL(/\/admin/);
    await expect(page.getByRole('heading', { name: TITLE })).toHaveCount(0);
  });
});
