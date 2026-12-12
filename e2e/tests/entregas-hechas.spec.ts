// US-10.02 Ver las entregas que ya he hecho (issue #79) · tests e2e de la tarea #612
// Generado con asistencia de IA (Claude) – revisado por Kai Oliveros, 12/12/2026
//
// Datos del seed: dani es rider aceptado y tiene seis entregas hechas (DEMO_RIDER_DELIVERIES de
// backend/prisma/demoData.ts, con fechas relativas al día del seed y entregadas a las 10:00 UTC del
// día de inicio); oscar es rider aceptado sin ninguna; carla es rider pendiente y ana no es rider.
// Otros specs pueden terminar más entregas de dani (seguimiento-entrega) o asignarle trabajos
// (trabajos-rider), así que las seis del seed se buscan en orden dentro de la lista, y el resto se
// compara con la API. Ningún test cambia datos (el error se simula sin llegar a la API): el spec se
// puede repetir sin volver a cargar el seed.
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const CARLA = { email: 'carla@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD };
const OSCAR = { email: 'oscar@rentit.test', password: PASSWORD };
const NOT_APPROVED = 'Solo los riders aceptados pueden ver los trabajos.';
const EMPTY = 'Todavía no has hecho ninguna entrega.';
const LOAD_FAILED = 'No hemos podido cargar tus entregas. Inténtalo de nuevo más tarde.';
const DAY_MS = 86_400_000;

// Las seis entregas hechas de dani en el seed, de la más reciente a la más antigua:
// objeto, barrio de recogida, barrio de entrega, franja y tarifa.
const SEED_DONE = [
  ['Proyector Epson Full HD', 'Sants', 'Sants', '10:00-12:00', '3.00'],
  ['Máquina de coser Singer', 'Sants', 'Gràcia', 'asap', '5.00'],
  ['Proyector Epson Full HD', 'Sants', 'Poblenou', '10:00-12:00', '7.00'],
  ['Barbacoa de carbón portátil', 'Les Corts', 'Sants', '10:00-12:00', '5.00'],
  ['Proyector Epson Full HD', 'Sants', 'Gràcia', 'asap', '5.00'],
  ['Máquina de coser Singer', 'Sants', 'Poblenou', '10:00-12:00', '7.00'],
] as const;

type User = { email: string; password: string };
type DoneJob = {
  id: string;
  item: { id: string; title: string };
  startDate: string;
  slot: string;
  fee: string;
  pickupNeighborhood: string;
  deliveryNeighborhood: string;
  deliveredAt: string;
};

// Por debajo de 1360 px la pestaña es una lista de tarjetas agrupadas por día; la hora, la de España.
test.use({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Madrid' });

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
  return ((await response.json()) as { token: string }).token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function doneJobs(request: APIRequestContext, user: User): Promise<DoneJob[]> {
  const response = await request.get(`${API_URL}/trabajos/hechos`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { jobs: DoneJob[] }).jobs;
}

async function myJobIds(request: APIRequestContext, user: User): Promise<string[]> {
  const response = await request.get(`${API_URL}/trabajos/mios`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { jobs: { id: string }[] }).jobs.map((job) => job.id);
}

// Las del seed, en orden, dentro de la lista de la API (antes, entre o después puede haber otras)
function seedJobs(jobs: DoneJob[]): DoneJob[] {
  const found: DoneJob[] = [];
  let from = 0;
  for (const [title, pickup, delivery, slot, fee] of SEED_DONE) {
    const index = jobs.findIndex(
      (job, position) =>
        position >= from &&
        job.item.title === title &&
        job.pickupNeighborhood === pickup &&
        job.deliveryNeighborhood === delivery &&
        job.slot === slot &&
        job.fee === fee,
    );
    expect(
      index,
      `Falta «${title}» (${delivery}) en su sitio: ¿está cargado el seed?`,
    ).toBeGreaterThanOrEqual(0);
    found.push(jobs[index]);
    from = index + 1;
  }
  return found;
}

// El día en España («AAAA-MM-DD») de una fecha, como la página
function spainDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(date);
}

function spainTime(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Madrid',
  }).format(new Date(iso));
}

// El título del día como en la página: «Hoy», «Ayer» o «Martes, 24 de noviembre»
function dayLabel(iso: string, now: Date): string {
  const day = spainDay(new Date(iso));
  const diff = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${spainDay(now)}T00:00:00Z`)) / DAY_MS,
  );
  if (diff === 0) return 'Hoy';
  if (diff === -1) return 'Ayer';
  const text = new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// «asap» → «Lo antes posible»; «10:00-12:00» → «De 10:00 a 12:00»
function formatSlot(slot: string): string {
  if (slot === 'asap') return 'Lo antes posible';
  const [from, to] = slot.split('-');
  return `De ${from} a ${to}`;
}

function formatFee(fee: string): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Number(fee));
}

function tab(page: Page, name: RegExp): Locator {
  return page.getByRole('navigation', { name: 'Trabajos' }).getByRole('link', { name });
}

// Todas las tarjetas de «Hechas», en el orden de la página
function doneCards(page: Page): Locator {
  return page.getByRole('list', { name: /^Entregas de / }).getByRole('listitem');
}

function trackingLink(page: Page, id: string): Locator {
  return page
    .getByRole('link', { name: 'Ver seguimiento' })
    .and(page.locator(`[href="/entregas/${id}"]`));
}

// Como el usuario: «Trabajos» en la cabecera y después la pestaña
async function openTab(page: Page, name: RegExp, path: string) {
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Trabajos' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Trabajos' })).toBeVisible();
  await tab(page, name).click();
  await expect(page).toHaveURL(path);
  await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
}

test.describe('US-10.02 Ver las entregas que ya he hecho', () => {
  // Criterios 1 y 2. El reloj se fija para que «Hoy» y los demás días no cambien a medianoche.
  test('«Hechas» lleva el número de entregas y las muestra de la más reciente a la más antigua, con su tarifa', async ({
    page,
    request,
  }) => {
    const now = new Date();
    await page.clock.setFixedTime(now);
    const jobs = await doneJobs(request, DANI);
    const times = jobs.map((job) => Date.parse(job.deliveredAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    // Las del seed, en su orden y entregadas a las 10:00 UTC del día de inicio
    for (const job of seedJobs(jobs)) {
      expect(job.deliveredAt).toBe(`${job.startDate.slice(0, 10)}T10:00:00.000Z`);
    }
    // La entrega ya está hecha: no salen las direcciones
    for (const job of jobs) {
      expect(job).not.toHaveProperty('pickupAddress');
      expect(job).not.toHaveProperty('deliveryAddress');
    }

    await login(page, DANI);
    await openTab(page, /^Hechas/, '/trabajos/hechas');
    await expect(tab(page, /^Hechas/)).toHaveText(`Hechas (${jobs.length})`);

    // El mismo orden que la API, entrega a entrega (hay títulos repetidos: se compara el enlace)
    await expect(doneCards(page)).toHaveCount(jobs.length);
    for (const [index, job] of jobs.entries()) {
      await expect(
        doneCards(page).nth(index).getByRole('link', { name: 'Ver seguimiento' }),
      ).toHaveAttribute('href', `/entregas/${job.id}`);
    }

    // Cada una va en la lista de su día, con el objeto, los barrios, la franja, la hora y la tarifa
    for (const job of jobs) {
      const card = page
        .getByRole('list', { name: `Entregas de ${dayLabel(job.deliveredAt, now)}` })
        .getByRole('listitem')
        .filter({ has: trackingLink(page, job.id) });
      await expect(card).toHaveCount(1);
      await expect(card.getByRole('heading', { level: 3 })).toHaveText(job.item.title);
      await expect(card.getByText('Entregada', { exact: true })).toBeVisible();
      await expect(card).toContainText(`Recogida ${job.pickupNeighborhood}`);
      await expect(card).toContainText(`Entrega ${job.deliveryNeighborhood}`);
      await expect(card).toContainText(
        `${formatSlot(job.slot)} · Entregada a las ${spainTime(job.deliveredAt)}`,
      );
      await expect(card).toContainText(`Tarifa ${formatFee(job.fee)}`);
    }
  });

  // Flujo, paso 3
  test('«Ver seguimiento» abre la entrega terminada', async ({ page, request }) => {
    const [latest] = await doneJobs(request, DANI);

    await login(page, DANI);
    await openTab(page, /^Hechas/, '/trabajos/hechas');
    await trackingLink(page, latest.id).click();

    await expect(page).toHaveURL(`/entregas/${latest.id}`);
    await expect(
      page.getByRole('heading', { level: 1, name: `Entrega de ${latest.item.title}` }),
    ).toBeVisible();
    // La entrega está hecha (y el alquiler, en curso o terminado): «Entregada» ya no es el paso actual
    await expect(page.getByRole('listitem').filter({ hasText: /Entregada \(hecho\)/ })).toHaveCount(
      1,
    );
  });

  // Criterio 3. Con el seed recién cargado dani no tiene trabajos pendientes: el caso «se queda con
  // las que faltan» lo cubre backend/tests/api/riderDoneJobs.test.ts.
  test('«Mis trabajos» ya no muestra las entregas hechas', async ({ page, request }) => {
    const done = await doneJobs(request, DANI);
    const mine = await myJobIds(request, DANI);
    for (const job of done) expect(mine).not.toContain(job.id);

    await login(page, DANI);
    await openTab(page, /^Mis trabajos/, '/trabajos/mios');
    await expect(tab(page, /^Mis trabajos/)).toHaveText(`Mis trabajos (${mine.length})`);
    await expect(tab(page, /^Hechas/)).toHaveText(`Hechas (${done.length})`);
    // Las que le quedan sí salen, cada una con su seguimiento; las hechas, no
    for (const id of mine) await expect(trackingLink(page, id)).toHaveCount(1);
    for (const job of done) await expect(trackingLink(page, job.id)).toHaveCount(0);

    // Control: el mismo localizador sí las encuentra en «Hechas»
    await tab(page, /^Hechas/).click();
    for (const job of done) await expect(trackingLink(page, job.id)).toHaveCount(1);
  });

  // Criterio 4
  test('sin entregas hechas muestra «Todavía no has hecho ninguna entrega.»', async ({
    page,
    request,
  }) => {
    expect(await doneJobs(request, OSCAR)).toEqual([]);

    await login(page, OSCAR);
    await openTab(page, /^Hechas/, '/trabajos/hechas');
    await expect(tab(page, /^Hechas/)).toHaveText('Hechas (0)');
    await expect(page.getByText(EMPTY)).toBeVisible();
    await expect(doneCards(page)).toHaveCount(0);
  });

  // Error al cargar (simulado): avisa y «Reintentar» vuelve a pedirlas
  test('si no se pueden cargar las entregas, avisa y «Reintentar» las carga', async ({
    page,
    request,
  }) => {
    const jobs = await doneJobs(request, DANI);
    await page.route('**/api/trabajos/hechos', (route) =>
      route.fulfill({ status: 500, json: { error: 'Error interno.' } }),
    );

    await login(page, DANI);
    await page.goto('/trabajos/hechas');
    await expect(page.getByRole('alert')).toHaveText(LOAD_FAILED);
    await expect(doneCards(page)).toHaveCount(0);

    await page.unroute('**/api/trabajos/hechos');
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(tab(page, /^Hechas/)).toHaveText(`Hechas (${jobs.length})`);
    await expect(doneCards(page)).toHaveCount(jobs.length);
  });

  // Errores: solo los riders aceptados
  test('solo los riders aceptados ven «Hechas»: ana y carla no entran y la API las rechaza', async ({
    page,
    request,
  }) => {
    for (const user of [ANA, CARLA]) {
      await login(page, user);
      await expect(
        page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Trabajos' }),
      ).toHaveCount(0);
      await page.goto('/trabajos/hechas');
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Trabajos' })).toHaveCount(0);
      await page.evaluate(() => window.localStorage.clear());

      const response = await request.get(`${API_URL}/trabajos/hechos`, {
        headers: auth(await apiToken(request, user)),
      });
      expect(response.status()).toBe(403);
      expect(await response.json()).toEqual({ error: NOT_APPROVED });
    }

    const anonymous = await request.get(`${API_URL}/trabajos/hechos`);
    expect(anonymous.status()).toBe(401);
    expect(await anonymous.json()).toEqual({ error: expect.any(String) });
  });
});
