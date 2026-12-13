// US-10.04 Ver cuánto he ganado por semana y por mes (issue #595) · tests e2e
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai
//
// Datos: no se cambia nada del seed. Para entregar con rider hacen falta las fotos del estado
// (US-09.02), que sin S3 (local y CI) no se pueden subir: las sumas se comprueban con las entregas
// hechas de dani (seis en el seed; otros specs pueden terminar más), calculando lo esperado desde
// `GET /api/trabajos/hechos`. El caso a cero usa un rider nuevo, con un trabajo aceptado sin
// entregar sobre un objeto propio que el admin retira al acabar. Se puede repetir sin `db:seed`.
// Los límites exactos (lunes, día 1 y hora de Madrid) los cubren los tests del backend (#605).
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD };
const NOT_APPROVED = 'Solo los riders aceptados pueden ver los trabajos.';
const LOAD_FAILED = 'No hemos podido cargar tus ganancias.';
const NO_DONE = 'Todavía no has hecho ninguna entrega.';
const DAY_MS = 86_400_000;

type Credentials = { email: string; password: string };
type Total = { amount: string; deliveries: number };
type Earnings = {
  week: Total;
  month: Total;
  total: Total;
  byMonth: (Total & { month: string })[];
};
type Job = { itemId: string; reservationId: string };
type DoneJob = { fee: string; deliveredAt: string };

test.use({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Madrid' });

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function uniqueId(): string {
  return `${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

// El día en España («AAAA-MM-DD»), como la API: nunca la fecha UTC del runner
function spainDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(date);
}

function todayInSpain(): string {
  return spainDay(new Date());
}

// El lunes de la semana de un día
function mondayOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function sumFees(jobs: DoneJob[]): Total {
  const cents = jobs.reduce((sum, job) => sum + Math.round(Number(job.fee) * 100), 0);
  return { amount: (cents / 100).toFixed(2), deliveries: jobs.length };
}

// Las ganancias que tienen que salir de una lista de entregas hechas
function expectedEarnings(jobs: DoneJob[]): Earnings {
  const today = todayInSpain();
  const dayOf = (job: DoneJob) => spainDay(new Date(job.deliveredAt));
  const inMonth = (month: string) => jobs.filter((job) => dayOf(job).startsWith(month));
  const months = [...new Set(jobs.map((job) => dayOf(job).slice(0, 7)))].sort().reverse();
  return {
    week: sumFees(jobs.filter((job) => dayOf(job) >= mondayOf(today) && dayOf(job) <= today)),
    month: sumFees(inMonth(today.slice(0, 7)).filter((job) => dayOf(job) <= today)),
    total: sumFees(jobs),
    byMonth: months.map((month) => ({ month, ...sumFees(inMonth(month)) })),
  };
}

function tomorrow(): string {
  return new Date(Date.parse(`${todayInSpain()}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

function euros(amount: string): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(
    Number(amount),
  );
}

// «2026-12» → «Diciembre de 2026», como la página
function monthName(month: string): string {
  const text = new Intl.DateTimeFormat('es-ES', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

async function login(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

async function apiToken(request: APIRequestContext, user: Credentials): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function newAccount(request: APIRequestContext, prefix: string): Promise<Credentials> {
  const id = uniqueId();
  const user = { email: `${prefix}${id}@rentit.test`, password: PASSWORD };
  const response = await request.post(`${API_URL}/auth/register`, {
    data: { ...user, username: `${prefix}_${id}` },
  });
  expect(response.status(), await response.text()).toBe(201);
  return user;
}

// Un rider nuevo, sin ninguna entrega: lo registra y lo acepta el admin
async function newRider(request: APIRequestContext): Promise<Credentials> {
  const id = uniqueId();
  const user = { email: `ganar${id}@rentit.test`, password: PASSWORD };
  const username = `ganar_${id}`;
  const registered = await request.post(`${API_URL}/riders`, {
    data: {
      ...user,
      username,
      phone: '612345678',
      zone: 'Sants',
      vehicle: 'bike',
      days: ['monday'],
      slots: ['morning'],
      acceptedTerms: true,
    },
  });
  expect(registered.status(), await registered.text()).toBe(201);

  const headers = auth(await apiToken(request, ADMIN));
  const list = await request.get(`${API_URL}/admin/riders`, { headers });
  expect(list.status()).toBe(200);
  const applications = (await list.json()) as { id: string; user: { username: string } }[];
  const application = applications.find((entry) => entry.user.username === username);
  expect(application, `No está la solicitud de ${username}`).toBeTruthy();
  const accepted = await request.post(`${API_URL}/admin/riders/${application!.id}/aceptar`, {
    headers,
  });
  expect(accepted.status(), await accepted.text()).toBeLessThan(300);
  return user;
}

// Un trabajo aceptado por el rider: objeto nuevo en Sants, pedido para mañana, pagado y asignado
async function newJob(
  request: APIRequestContext,
  tokens: { owner: string; renter: string; rider: string },
  neighborhood: string,
): Promise<Job> {
  const categories = (await (await request.get(`${API_URL}/categorias`)).json()) as {
    id: string;
    name: string;
  }[];
  const published = await request.post(`${API_URL}/objetos`, {
    headers: auth(tokens.owner),
    data: {
      title: `Ganancias e2e ${uniqueId()}`,
      description: 'Objeto de prueba para el e2e de las ganancias del rider.',
      categoryId: categories.find((category) => category.name === 'Otros')?.id,
      dailyPrice: 95,
      neighborhood: 'Sants',
      address: 'Carrer de Sants, 140, 2º 1ª',
      homeDelivery: true,
      riderDelivery: true,
      pickupPointDelivery: false,
    },
  });
  expect(published.status(), await published.text()).toBe(201);
  const itemId = ((await published.json()) as { id: string }).id;

  const date = tomorrow();
  const reserved = await request.post(`${API_URL}/reservas`, {
    headers: auth(tokens.renter),
    data: {
      itemId,
      startDate: date,
      endDate: date,
      deliveryMode: 'rider',
      slot: '17:00-19:00',
      deliveryAddress: `Carrer de la Prova e2e, ${uniqueId()}`,
      deliveryNeighborhood: neighborhood,
      confirmationTokenId: 'ctoken_simulado',
    },
  });
  expect(reserved.status(), await reserved.text()).toBe(201);
  const reservationId = ((await reserved.json()) as { id: string }).id;

  for (const [path, token] of [
    [`reservas/${reservationId}/aceptar`, tokens.owner],
    [`trabajos/${reservationId}/aceptar`, tokens.rider],
  ]) {
    const response = await request.post(`${API_URL}/${path}`, { headers: auth(token) });
    expect(response.status(), await response.text()).toBe(200);
  }
  return { itemId, reservationId };
}

// Limpieza: el admin retira el objeto y la solicitud se cancela (deja de salir en «Trabajos»)
async function cleanUp(request: APIRequestContext, { itemId }: Job) {
  const response = await request.post(`${API_URL}/admin/objetos/${itemId}/retirar`, {
    headers: auth(await apiToken(request, ADMIN)),
    data: { reason: 'other', details: 'Limpieza del e2e de las ganancias.' },
  });
  expect(response.status(), await response.text()).toBeLessThan(300);
}

async function getEarnings(request: APIRequestContext, token: string): Promise<Earnings> {
  const response = await request.get(`${API_URL}/trabajos/ganancias`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()) as Earnings;
}

function summary(page: Page): Locator {
  return page.getByRole('region', { name: 'Tus ganancias' });
}

// Las tres cifras, cada una con su título, sus euros y sus entregas
async function expectFigures(page: Page, earnings: Pick<Earnings, 'week' | 'month' | 'total'>) {
  const figures = summary(page).getByRole('listitem');
  await expect(figures).toHaveCount(3);
  const expected = [
    ['Esta semana', earnings.week],
    ['Este mes', earnings.month],
    ['Total', earnings.total],
  ] as const;
  for (const [index, [label, { amount, deliveries }]] of expected.entries()) {
    const count = `${deliveries} ${deliveries === 1 ? 'entrega' : 'entregas'}`;
    await expect(figures.nth(index).locator('span')).toHaveText([label, euros(amount), count]);
  }
}

// «Por meses»: la cabecera y una fila por mes, en el mismo orden
async function expectMonths(page: Page, byMonth: Earnings['byMonth']) {
  await expect(page.getByRole('heading', { level: 2, name: 'Por meses' })).toBeVisible();
  const rows = summary(page).getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(byMonth.length + 1);
  await expect(rows.nth(0).getByRole('columnheader')).toHaveText(['Mes', 'Entregas', 'Ganado']);
  for (const [index, row] of byMonth.entries()) {
    const line = rows.nth(index + 1);
    await expect(line.getByRole('rowheader')).toHaveText(monthName(row.month));
    await expect(line.getByRole('cell')).toHaveText([String(row.deliveries), euros(row.amount)]);
  }
}

// Como el usuario: «Trabajos» en la cabecera y la pestaña «Hechas»
async function openDone(page: Page) {
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Trabajos' })
    .click();
  await page
    .getByRole('navigation', { name: 'Trabajos' })
    .getByRole('link', { name: /^Hechas/ })
    .click();
  await expect(page).toHaveURL('/trabajos/hechas');
}

test.describe('US-10.04 Ver cuánto he ganado por semana y por mes', () => {
  // Criterios 1, 2 y 3. Las seis entregas de dani en el seed suman 32 €
  test('las cifras y «Por meses» suman la tarifa de las entregas terminadas', async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, DANI);
    const response = await request.get(`${API_URL}/trabajos/hechos`, { headers: auth(token) });
    expect(response.status()).toBe(200);
    const { jobs } = (await response.json()) as { jobs: DoneJob[] };
    const expected = expectedEarnings(jobs);
    expect(expected.total.deliveries, '¿Está cargado el seed?').toBeGreaterThanOrEqual(6);
    expect(Number(expected.total.amount)).toBeGreaterThanOrEqual(32);
    expect(await getEarnings(request, token)).toEqual(expected);

    await login(page, DANI);
    await openDone(page);
    await expectFigures(page, expected);
    await expectMonths(page, expected.byMonth);
    // Las mismas entregas salen debajo, en la lista de «Hechas»
    await expect(page.getByRole('link', { name: 'Ver seguimiento' })).toHaveCount(jobs.length);
  });

  // Error «sin entregas» y criterio 3: un trabajo aceptado pero sin entregar no suma
  test('sin entregas terminadas, las tres cifras salen a 0 € y no hay «Por meses»', async ({
    page,
    request,
  }) => {
    const rider = await newRider(request);
    const tokens = {
      rider: await apiToken(request, rider),
      owner: await apiToken(request, await newAccount(request, 'prop')),
      renter: await apiToken(request, await newAccount(request, 'arr')),
    };
    const zero = { amount: '0.00', deliveries: 0 };
    const empty = { week: zero, month: zero, total: zero, byMonth: [] };
    const job = await newJob(request, tokens, 'Gràcia');

    try {
      expect(await getEarnings(request, tokens.rider)).toEqual(empty);
      await login(page, rider);
      await openDone(page);
      await expectFigures(page, empty);
      await expect(page.getByText(NO_DONE)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Por meses' })).toHaveCount(0);
      await expect(summary(page).getByRole('table')).toHaveCount(0);
    } finally {
      await cleanUp(request, job);
    }
  });

  // Criterio 2 con varios meses y años. No se pueden crear entregas de meses anteriores por la API
  // (la fecha de entrega es la de ahora): la respuesta se simula y se comprueba cómo la enseña la web
  test('«Por meses» muestra cada mes del más reciente al más antiguo, con sus entregas y lo ganado', async ({
    page,
  }) => {
    const earnings: Earnings = {
      week: { amount: '3.00', deliveries: 1 },
      month: { amount: '8.00', deliveries: 2 },
      total: { amount: '1234.00', deliveries: 210 },
      byMonth: [
        { month: '2026-12', amount: '8.00', deliveries: 2 },
        { month: '2026-11', amount: '1219.00', deliveries: 207 },
        { month: '2025-12', amount: '7.00', deliveries: 1 },
      ],
    };
    await page.route('**/api/trabajos/ganancias', (route) => route.fulfill({ json: earnings }));

    await login(page, DANI);
    await openDone(page);
    await expectFigures(page, earnings);
    await expectMonths(page, earnings.byMonth);
  });

  // Error al cargar (simulado): avisa sin cifras y la lista de «Hechas» se sigue viendo
  test('si no se pueden cargar las ganancias, avisa y «Hechas» se sigue viendo', async ({
    page,
  }) => {
    await page.route('**/api/trabajos/ganancias', (route) =>
      route.fulfill({ status: 500, json: { error: 'Error interno.' } }),
    );

    await login(page, DANI);
    await openDone(page);
    await expect(page.getByRole('alert')).toHaveText(LOAD_FAILED);
    await expect(summary(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ver seguimiento' }).first()).toBeVisible();
  });

  // Errores de la API: solo los riders aceptados
  test('la API solo da las ganancias a un rider aceptado', async ({ request }) => {
    const notRider = await request.get(`${API_URL}/trabajos/ganancias`, {
      headers: auth(await apiToken(request, ANA)),
    });
    expect(notRider.status()).toBe(403);
    expect(await notRider.json()).toEqual({ error: NOT_APPROVED });

    const anonymous = await request.get(`${API_URL}/trabajos/ganancias`);
    expect(anonymous.status()).toBe(401);
    expect(await anonymous.json()).toEqual({ error: expect.any(String) });
  });
});
