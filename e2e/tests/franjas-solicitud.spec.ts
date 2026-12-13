// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * US-05.06 Elegir la hora de entrega solo entre las franjas del propietario (issue #587) · tarea S3-T86 (#689)
 * Casos CP-HOR-01..06 de docs/testing.md. Necesita el frontend y el backend en marcha y
 * `npm run db:seed` ejecutado. Del seed se usa el «Altavoz Bluetooth JBL» de bruno, que solo se
 * entrega por rider de 17:00 a 21:00 (solo se lee y se solicita para fechas lejanas). El caso que
 * cambia las franjas publica un objeto propio y lo retira al acabar.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
type User = typeof ANA;

const SPEAKER = 'Altavoz Bluetooth JBL';
const ALL_SLOTS = [
  '09:00-11:00',
  '11:00-13:00',
  '13:00-15:00',
  '15:00-17:00',
  '17:00-19:00',
  '19:00-21:00',
];
const SPEAKER_SLOTS = ['17:00-19:00', '19:00-21:00'];
const NOT_ACCEPTED = 'Esa hora de entrega no está disponible.';
const NO_SLOTS =
  'El propietario no entrega por rider a ninguna hora que quede libre ese día. Elige otra forma de entrega o cambia las fechas.';

const label = (slot: string) => slot.replace('-', ' – ');

async function login(page: Page, user: User) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

async function apiToken(request: APIRequestContext, user: User): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Fecha de hoy en España, en AAAA-MM-DD, más los días que se pidan.
function spainDate(plusDays = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + plusDays);
  return date.toISOString().slice(0, 10);
}

// Un día lejano y distinto en cada ejecución, para no chocar con las solicitudes de otros tests.
function farDate(): string {
  return spainDate(2000 + Math.floor(Math.random() * 1500));
}

const inputDate = (iso: string) => iso.split('-').reverse().join('/');

async function speakerId(request: APIRequestContext): Promise<string> {
  const response = await request.get(`${API_URL}/objetos`, { params: { q: SPEAKER } });
  const { items } = (await response.json()) as { items: { id: string; title: string }[] };
  const item = items.find((candidate) => candidate.title === SPEAKER);
  expect(item, `Falta «${SPEAKER}»: ejecuta el seed`).toBeTruthy();
  return item!.id;
}

async function deliveryOptions(request: APIRequestContext, itemId: string, startDate: string) {
  const response = await request.get(`${API_URL}/objetos/${itemId}/entrega`, {
    params: { startDate },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as { slots: string[]; asap: boolean };
}

async function openRiderStep(page: Page, itemId: string, startDate: string) {
  await page.goto(`/objetos/${itemId}`);
  await page.getByLabel('Fecha de inicio').fill(inputDate(startDate));
  await page.getByLabel('Fecha de fin').fill(inputDate(startDate));
  await page.getByRole('button', { name: 'Solicitar alquiler' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Entrega', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Entrega por rider' }).check();
}

const slotSelect = (page: Page) => page.getByLabel(/Hora de entrega/);
const slotOptions = (page: Page) => slotSelect(page).locator('option:not([value=""])');

async function fillAddress(page: Page) {
  await page.getByLabel('Dirección de entrega').fill('Carrer de Prova, 1');
  await page.getByLabel('Barrio de entrega').selectOption({ label: 'Gràcia' });
  await expect(page.locator('.rental-delivery-price')).toContainText('Entrega por rider:');
}

async function riderRequest(
  request: APIRequestContext,
  itemId: string,
  slot: string,
  startDate: string,
) {
  return request.post(`${API_URL}/reservas`, {
    headers: auth(await apiToken(request, ANA)),
    data: {
      itemId,
      startDate,
      endDate: startDate,
      deliveryMode: 'rider',
      slot,
      deliveryAddress: 'Carrer de Prova, 1',
      deliveryNeighborhood: 'Gràcia',
      confirmationTokenId: 'ctoken_simulado',
    },
  });
}

// Un objeto de bruno que solo se entrega por rider, para que las solicitudes del test no se mezclen
// con las del seed (otros specs cuentan con que del altavoz solo esté la suya).
async function publishRiderItem(request: APIRequestContext, riderSlots: string[]) {
  const owner = auth(await apiToken(request, BRUNO));
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const fields = {
    title: `Objeto de franjas ${Date.now()}`,
    description: 'Objeto de prueba para las franjas de entrega.',
    categoryId: categories.find((category) => category.name === 'Otros')?.id,
    dailyPrice: 95,
    neighborhood: 'Sants',
    homeDelivery: false,
    riderDelivery: true,
    pickupPointDelivery: false,
    address: 'Carrer de Prova, 2',
  };
  const created = await request.post(`${API_URL}/objetos`, {
    headers: owner,
    data: { ...fields, riderSlots },
  });
  expect(created.status(), await created.text()).toBe(201);
  return { owner, fields, itemId: (await created.json()).id as string };
}

test.describe('US-05.06 Hora de entrega con las franjas del propietario', () => {
  // Criterio 1
  test('[CP-HOR-01] «Hora de entrega» solo muestra las franjas que acepta el propietario', async ({
    page,
    request,
  }) => {
    const itemId = await speakerId(request);
    await login(page, ANA);
    await openRiderStep(page, itemId, farDate());

    // Otro día: sus dos franjas y sin «Lo antes posible».
    await expect(slotOptions(page)).toHaveText(SPEAKER_SLOTS.map(label));
  });

  // Criterio 2
  test('[CP-HOR-02] empezando hoy, «Lo antes posible» solo sale si la franja en curso es suya', async ({
    page,
    request,
  }) => {
    const itemId = await speakerId(request);
    const today = spainDate();
    const options = await deliveryOptions(request, itemId, today);
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Madrid',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(new Date()),
    );
    // El altavoz solo acepta de 17:00 a 21:00.
    expect(options.asap).toBe(hour >= 17 && hour < 21);

    await login(page, ANA);
    await openRiderStep(page, itemId, today);
    if (options.slots.length === 0 && !options.asap) {
      await expect(page.getByRole('alert').filter({ hasText: NO_SLOTS })).toBeVisible();
      return;
    }
    await expect(slotOptions(page)).toHaveText([
      ...(options.asap ? ['Lo antes posible'] : []),
      ...options.slots.map(label),
    ]);
  });

  // Criterio 3. A qué horas pasa depende del reloj del servidor: la respuesta sin franjas se
  // simula (las franjas ya empezadas las prueba la API en `ownerRiderSlots.test.ts`).
  test('[CP-HOR-03] sin franjas ese día sale el aviso y no se puede continuar con rider', async ({
    page,
    request,
  }) => {
    const itemId = await speakerId(request);
    await page.route(/\/objetos\/[0-9a-f-]{36}\/entrega\?/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), slots: [], asap: false },
      });
    });
    await login(page, ANA);
    await openRiderStep(page, itemId, farDate());

    await expect(page.getByRole('alert').filter({ hasText: NO_SLOTS })).toBeVisible();
    await expect(slotSelect(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled();

    // Con otra forma de entrega el aviso se quita y se puede seguir.
    await page.getByRole('radio', { name: /punto de recogida/i }).check();
    await expect(page.getByRole('alert').filter({ hasText: NO_SLOTS })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeEnabled();
  });

  // Criterio 4
  test('[CP-HOR-04] la API rechaza una franja que el propietario no acepta', async ({
    request,
  }) => {
    const response = await riderRequest(request, await speakerId(request), ALL_SLOTS[0], farDate());

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: NOT_ACCEPTED, field: 'slot' });
  });

  // Flujo 3 y «Al terminar»
  test('[CP-HOR-05] con una franja suya sigue a «Confirmar y pagar» y la solicitud la guarda', async ({
    page,
    request,
  }) => {
    const { itemId } = await publishRiderItem(request, SPEAKER_SLOTS);
    const startDate = farDate();
    await login(page, ANA);
    await openRiderStep(page, itemId, startDate);
    await slotSelect(page).selectOption({ label: label(SPEAKER_SLOTS[0]) });
    await fillAddress(page);
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Confirmar y pagar' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Tu solicitud' })).toContainText(
      `Entrega por rider · ${label(SPEAKER_SLOTS[0])}`,
    );
    await page.getByLabel('Número de tarjeta').fill('4242 4242 4242 4242');
    await page.getByLabel('Caducidad').fill('12/40');
    await page.getByLabel('CVC').fill('123');
    await page.getByRole('button', { name: 'Confirmar y enviar solicitud' }).click();
    await expect(page).toHaveURL('/mis-solicitudes');
  });

  // Error: la franja deja de valer entre elegirla y confirmar
  test('[CP-HOR-06] si el propietario quita la franja antes de confirmar, se avisa y se elige otra', async ({
    page,
    request,
  }) => {
    const { owner, fields, itemId } = await publishRiderItem(request, ['17:00-19:00']);

    try {
      await login(page, ANA);
      await openRiderStep(page, itemId, farDate());
      await slotSelect(page).selectOption({ label: label('17:00-19:00') });
      await fillAddress(page);
      await page.getByRole('button', { name: 'Continuar' }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Confirmar y pagar' }),
      ).toBeVisible();

      const edited = await request.patch(`${API_URL}/objetos/${itemId}`, {
        headers: owner,
        data: { ...fields, deposit: 0, riderSlots: ['19:00-21:00'] },
      });
      expect(edited.status(), await edited.text()).toBe(200);

      await page.getByLabel('Número de tarjeta').fill('4242 4242 4242 4242');
      await page.getByLabel('Caducidad').fill('12/40');
      await page.getByLabel('CVC').fill('123');
      await page.getByRole('button', { name: 'Confirmar y enviar solicitud' }).click();
      await expect(page.getByRole('alert').filter({ hasText: NOT_ACCEPTED })).toBeVisible();

      await page.getByRole('link', { name: 'Cambiar la entrega' }).click();
      await expect(slotSelect(page)).toHaveAccessibleDescription(NOT_ACCEPTED);
      await expect(slotOptions(page)).toHaveText([label('19:00-21:00')]);
      await expect(page.getByLabel('Dirección de entrega')).toHaveValue('Carrer de Prova, 1');
    } finally {
      await request.post(`${API_URL}/objetos/${itemId}/retirar`, {
        headers: owner,
        data: {},
      });
    }
  });
});
