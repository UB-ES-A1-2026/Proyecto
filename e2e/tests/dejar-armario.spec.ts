/**
 * US-05.03 Dejar el objeto en el armario del punto de recogida (issue #68) · tests e2e de la tarea #656
 * Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
 *
 * Escritos desde los criterios de #68, su wireframe y el contrato publicado en la issue.
 *
 * Datos del seed (backend/prisma/demoData.ts, #646), que solo usa este e2e:
 * - «Nevera portátil de 24 litros» de ana, pagada por bruno a 5 días (3 días × 6 €), en el punto de
 *   recogida «Mercat de Sant Antoni» y con las fotos de la entrega confirmadas. Es el único alquiler
 *   del seed en ese punto, así que sus 4 taquillas empiezan libres.
 *
 * Sin S3 no se pueden subir fotos por la API, así que no se puede crear otra reserva con las fotos
 * confirmadas: todo lo del armario pasa en la de la nevera.
 * - Los tests del primer bloque no la cambian: cada uno empieza soltando por la API la taquilla que
 *   hubiera guardada y se pueden repetir sin volver a cargar el seed (mientras la nevera no se haya
 *   dejado dentro). Los avisos de error usan reservas nuevas de dentro de 6 a 7 años, sin fotos.
 * - «Sin taquillas libres» se simula con `page.route`: llenar las 4 taquillas pide 4 reservas con
 *   las fotos confirmadas en el mismo punto.
 * - El segundo bloque deja la nevera en el armario, bruno la ve, y después bruno cancela y ana la
 *   saca. Va al final y sin reintentos, porque gasta la nevera: antes de repetir el fichero,
 *   `npm run db:seed`. Cada test la deja dentro por la API si hace falta, así que se puede lanzar
 *   solo. «Ya tengo el objeto»
 *   con el objeto dentro simula la respuesta de la API, porque hacerlo de verdad dejaría la nevera
 *   en curso y ya no se podría cancelar; lo que hace el backend lo cubren sus tests de API (#646).
 */
import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const VECINO = { email: 'vecino1@rentit.test', password: PASSWORD };
const FRIDGE = 'Nevera portátil de 24 litros';
const HOME_ITEM = 'Cortacésped eléctrico';
const POINT = 'Mercat de Sant Antoni';
const POINT_ADDRESS = "Carrer del Comte d'Urgell, 1";
// 3 días a 6 € del seed
const FRIDGE_RENT = 18;
const NOTICE = `${FRIDGE} ya está en el armario de ${POINT}`;
const LOCKER_TITLE = 'Armario del punto de recogida';
const PHOTOS_FIRST = 'Primero sube las fotos del estado del objeto.';
const NO_LOCKERS = `No quedan taquillas libres en ${POINT}. Inténtalo más tarde.`;
const CANCELLED = 'Este alquiler se ha cancelado: ya no hay ninguna entrega que hacer.';
const STEP_TIME = /\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
// Como en el seguimiento (US-05.02): lo que hace una persona le llega a la otra sin recargar
const LIVE_TIMEOUT = 10_000;

type User = { email: string; password: string };
type Locker = {
  number: number;
  pickupPoint: { name: string; address: string };
  assignedAt: string;
  expiresAt: string;
  depositedAt: string | null;
};
type Tracking = {
  reservationId: string;
  reservationStatus: string;
  status: string;
  steps: { status: string; at: string | null }[];
  locker: Locker | null;
};
type Reservation = {
  id: string;
  status: string;
  startDate: string;
  item: { title: string };
  delivery: { mode: string; pickupPoint: { name: string } | null } | null;
  lockerToCollect?: boolean;
};

async function login(page: Page, user: User) {
  await page.goto('/login');
  await page.evaluate(() => window.localStorage.clear());
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

// Una página con su propia sesión, para ver la misma entrega a la vez desde la otra cuenta
async function pageAs(browser: Browser, user: User, viewport?: { width: number; height: number }) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport });
  const page = await context.newPage();
  await login(page, user);
  return page;
}

async function apiToken(request: APIRequestContext, user: User): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function myReservations(request: APIRequestContext, user: User) {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as { sent: Reservation[]; received: Reservation[] };
}

// La nevera del seed entre las enviadas de bruno: es su única reserva de la nevera (las que crean
// los tests son de vecino1), así que repetir el seed la devuelve a «pagada»
async function fridgeReservation(request: APIRequestContext, statuses: string[]) {
  const reservation = (await myReservations(request, BRUNO)).sent.find(
    (candidate) => candidate.item.title === FRIDGE && statuses.includes(candidate.status),
  );
  expect(
    reservation,
    `No está la reserva de la nevera en ${statuses.join('/')}: npm run db:seed`,
  ).toBeTruthy();
  expect(reservation!.delivery?.pickupPoint?.name).toBe(POINT);
  return reservation!;
}

async function tracking(request: APIRequestContext, user: User, id: string): Promise<Tracking> {
  const response = await request.get(`${API_URL}/entregas/${id}`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as Tracking;
}

// Deja la nevera sin taquilla guardada, para que cada test del primer bloque empiece igual. Si una
// ejecución anterior se quedó a medias con una nevera cancelada dentro del armario (repetir el seed
// solo limpia la reserva nueva), ana la saca antes: así las 4 taquillas del punto vuelven a estar libres.
async function freeFridgeLocker(request: APIRequestContext): Promise<string> {
  const ana = auth(await apiToken(request, ANA));
  const leftovers = (await myReservations(request, ANA)).received.filter(
    (candidate) =>
      candidate.item.title === FRIDGE &&
      candidate.status === 'cancelled' &&
      candidate.lockerToCollect === true,
  );
  for (const { id: leftover } of leftovers) {
    const collected = await request.post(`${API_URL}/entregas/${leftover}/taquilla/recogida`, {
      headers: ana,
    });
    expect(collected.status()).toBe(200);
  }
  const { id } = await fridgeReservation(request, ['paid']);
  const { locker } = await tracking(request, ANA, id);
  expect(
    locker?.depositedAt ?? null,
    'La nevera ya está dentro del armario: npm run db:seed para repetir',
  ).toBeNull();
  if (locker) {
    const released = await request.delete(`${API_URL}/entregas/${id}/taquilla`, {
      headers: ana,
    });
    expect(released.status()).toBe(200);
  }
  return id;
}

// Los avisos «{objeto} ya está en el armario de {punto}» de una reserva
async function lockerNotices(request: APIRequestContext, user: User, id: string) {
  const response = await request.get(`${API_URL}/notificaciones`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  const { notifications } = (await response.json()) as {
    notifications: {
      id: string;
      message: string;
      reservationId: string;
      read: boolean;
      link: string;
    }[];
  };
  return notifications.filter((notice) => notice.message === NOTICE && notice.reservationId === id);
}

// Deja la nevera dentro del armario si aún no lo está, para que «Ya tengo el objeto» y la
// cancelación se puedan lanzar también solos (con `-g`), sin depender del test que la deja
async function ensureFridgeInLocker(request: APIRequestContext): Promise<string> {
  const { id } = await fridgeReservation(request, ['paid']);
  if ((await tracking(request, ANA, id)).locker?.depositedAt) return id;
  await requestLockerApi(request, id);
  const deposited = await request.post(`${API_URL}/entregas/${id}/taquilla/depositada`, {
    headers: auth(await apiToken(request, ANA)),
  });
  expect(deposited.status()).toBe(200);
  return id;
}

async function requestLockerApi(request: APIRequestContext, id: string): Promise<Tracking> {
  const response = await request.post(`${API_URL}/entregas/${id}/taquilla`, {
    headers: auth(await apiToken(request, ANA)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as Tracking;
}

function todayInSpain(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

async function itemId(request: APIRequestContext, title: string): Promise<string> {
  const response = await request.get(`${API_URL}/objetos`, { params: { q: title } });
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: { id: string; title: string }[] };
  const item = items.find((candidate) => candidate.title === title);
  expect(item, `No está «${title}»: falta el seed`).toBeTruthy();
  return item!.id;
}

// Reserva pagada nueva a ana, de dentro de 6 a 7 años y sin fotos de la entrega. La pide vecino1 y
// no bruno: el seed rehace una reserva por objeto y arrendatario, y con otra de bruno podría rehacer
// esta en vez de la suya
async function newPaidReservation(
  request: APIRequestContext,
  title: string,
  mode: 'pickup_point' | 'home',
): Promise<string> {
  const renter = auth(await apiToken(request, VECINO));
  const id = await itemId(request, title);
  for (let attempt = 0; attempt < 5; attempt++) {
    const startDate = addDays(todayInSpain(), 6 * 365 + Math.floor(Math.random() * 365));
    let pickupPointId: string | undefined;
    if (mode === 'pickup_point') {
      const options = await request.get(`${API_URL}/objetos/${id}/entrega`, {
        params: { startDate },
      });
      const { pickupPoints } = (await options.json()) as {
        pickupPoints: { id: string; name: string }[];
      };
      pickupPointId = pickupPoints.find((point) => point.name === POINT)?.id;
      expect(pickupPointId, `No está el punto ${POINT}`).toBeTruthy();
    }
    const created = await request.post(`${API_URL}/reservas`, {
      headers: renter,
      data: {
        itemId: id,
        startDate,
        endDate: startDate,
        deliveryMode: mode,
        pickupPointId,
        confirmationTokenId: 'ctoken_simulado',
      },
    });
    if (created.status() === 409) continue;
    expect(created.status()).toBe(201);
    const { id: reservationId } = (await created.json()) as { id: string };
    const accepted = await request.post(`${API_URL}/reservas/${reservationId}/aceptar`, {
      headers: auth(await apiToken(request, ANA)),
    });
    expect(accepted.status()).toBe(200);
    expect(((await accepted.json()) as { status: string }).status).toBe('paid');
    return reservationId;
  }
  throw new Error(`No se ha podido crear una reserva libre de «${title}» tras cinco intentos.`);
}

// Hora de Barcelona, como «Te la guardamos hasta las 12:40»
function clock(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

function euros(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')}\\s€`;
}

async function openTracking(page: Page, id: string) {
  await page.goto(`/entregas/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: `Entrega de ${FRIDGE}` })).toBeVisible();
}

function lockerBlock(page: Page, title = LOCKER_TITLE): Locator {
  return page.getByRole('region', { name: title });
}

function steps(page: Page): Locator {
  return page.getByRole('listitem');
}

function inLockerStep(page: Page, number: number): Locator {
  return steps(page).filter({ hasText: `En el armario · taquilla ${number}` });
}

// La tarjeta de una reserva en «Mis solicitudes», por el enlace a su entrega
async function openCardWithDelivery(page: Page, section: 'Enviadas' | 'Recibidas', id: string) {
  await page.goto('/mis-solicitudes');
  const card = page
    .getByRole('region', { name: section })
    .getByRole('article')
    .filter({ has: page.locator(`a[href="/entregas/${id}"]`) });
  await card.getByRole('button', { name: new RegExp(FRIDGE) }).click();
  return card;
}

// Una tarjeta de la nevera por sus fechas (cancelada, la de bruno ya no lleva «Ver entrega»)
function fridgeCard(page: Page, section: 'Enviadas' | 'Recibidas', dates: string): Locator {
  return page
    .getByRole('region', { name: section })
    .getByRole('article')
    .filter({ hasText: FRIDGE })
    .filter({ has: page.locator('.reservation-card-dates', { hasText: dates }) })
    .first();
}

function noHorizontalScroll(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

test.describe('US-05.03 Dejar el objeto en el armario del punto de recogida', () => {
  test.use({ reducedMotion: 'reduce' });
  test.describe.configure({ timeout: 60_000 });

  test.describe('sin dejar nada dentro (se puede repetir)', () => {
    // Criterios 1 y 2
    test('ana pide una taquilla desde «Ver entrega» y ve su número y hasta qué hora se la guardan', async ({
      page,
      request,
    }) => {
      const id = await freeFridgeLocker(request);
      await login(page, ANA);
      const card = await openCardWithDelivery(page, 'Recibidas', id);
      await card.getByRole('link', { name: 'Ver entrega' }).click();
      await expect(page).toHaveURL(new RegExp(`/entregas/${id}$`));
      await expect(
        page.getByRole('heading', { level: 1, name: `Entrega de ${FRIDGE}` }),
      ).toBeVisible();

      const block = lockerBlock(page);
      const ask = block.getByRole('button', { name: 'Dejar en el armario' });
      await expect(ask).toBeEnabled();
      await expect(block).toContainText(
        'Si no quieres quedar con bruno, deja el objeto en una taquilla del punto de recogida',
      );

      const before = Date.now();
      await ask.click();
      const where = block.getByText(/^Deja .+ en la taquilla \d+ de .+\.$/);
      await expect(where).toBeVisible();

      const { locker, status, reservationStatus } = await tracking(request, ANA, id);
      expect(locker).not.toBeNull();
      // La taquilla libre de número más bajo: con el seed, las 4 del punto están libres
      expect(locker!.number).toBe(1);
      expect(locker!.pickupPoint.name).toBe(POINT);
      expect(locker!.depositedAt).toBeNull();
      expect(Date.parse(locker!.assignedAt)).toBeGreaterThanOrEqual(before - 60_000);
      expect(Date.parse(locker!.expiresAt) - Date.parse(locker!.assignedAt)).toBe(TWO_HOURS_MS);
      // Pedirla no cambia la entrega ni la reserva
      expect(status).toBe('pending');
      expect(reservationStatus).toBe('paid');

      await expect(where).toHaveText(`Deja ${FRIDGE} en la taquilla 1 de ${POINT}.`);
      await expect(block).toContainText(POINT_ADDRESS);
      await expect(block).toContainText(
        `Te la guardamos hasta las ${clock(locker!.expiresAt)}. Si no la usas, se libera sola.`,
      );
      await expect(block.getByRole('button', { name: 'Ya lo he dejado' })).toBeVisible();
      await expect(
        block.getByRole('button', { name: 'Ya no lo dejaré en el armario' }),
      ).toBeVisible();
      await expect(steps(page).filter({ hasText: 'En el armario' })).toHaveCount(0);

      // Al recargar o pedirla otra vez sale la misma
      await page.reload();
      await expect(
        lockerBlock(page).getByText(`Deja ${FRIDGE} en la taquilla 1 de ${POINT}.`),
      ).toBeVisible();
      const again = await requestLockerApi(request, id);
      expect(again.locker!.number).toBe(1);
      expect(again.locker!.assignedAt).toBe(locker!.assignedAt);
      await freeFridgeLocker(request);
    });

    // Al terminar: el arrendatario no ve nada hasta que el objeto está dentro (decisión del 13/12)
    test('bruno no ve la taquilla mientras ana solo la tiene pedida', async ({ page, request }) => {
      const id = await freeFridgeLocker(request);
      await requestLockerApi(request, id);

      const seen = await tracking(request, BRUNO, id);
      expect(seen.locker).toBeNull();

      await login(page, BRUNO);
      await openTracking(page, id);
      await expect(page.getByRole('button', { name: 'Ya tengo el objeto' })).toBeVisible();
      await expect(lockerBlock(page)).toHaveCount(0);
      await expect(page.getByText(/taquilla/i)).toHaveCount(0);
      await expect(steps(page).filter({ hasText: 'En el armario' })).toHaveCount(0);
    });

    // Decisión del 13/12: se puede soltar antes de dejar nada
    test('«Ya no lo dejaré en el armario» suelta la taquilla y vuelve a «Dejar en el armario»', async ({
      page,
      request,
    }) => {
      const id = await freeFridgeLocker(request);
      const { locker } = await requestLockerApi(request, id);

      await login(page, ANA);
      await openTracking(page, id);
      const block = lockerBlock(page);
      await expect(block).toContainText(`en la taquilla ${locker!.number} de ${POINT}`);
      await block.getByRole('button', { name: 'Ya no lo dejaré en el armario' }).click();

      await expect(page.getByText(`Hemos liberado la taquilla ${locker!.number}.`)).toBeVisible();
      await expect(block.getByRole('button', { name: 'Dejar en el armario' })).toBeEnabled();
      await expect(block.getByRole('button', { name: 'Ya lo he dejado' })).toHaveCount(0);
      expect((await tracking(request, ANA, id)).locker).toBeNull();

      // Sin taquilla, soltarla otra vez por la API no hace nada y lo dice
      const twice = await request.delete(`${API_URL}/entregas/${id}/taquilla`, {
        headers: auth(await apiToken(request, ANA)),
      });
      expect(twice.status()).toBe(409);
      expect(await twice.json()).toEqual({
        error: 'Ya no tienes ninguna taquilla guardada: han pasado 2 horas. Pide otra.',
      });
    });

    // Criterio 4. Simulado: llenar las 4 taquillas pide 4 reservas con fotos en el mismo punto
    test('sin taquillas libres sale el aviso y no cambia nada', async ({ page, request }) => {
      const id = await freeFridgeLocker(request);
      let asked = 0;
      await page.route(`**/api/entregas/${id}/taquilla`, (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        asked += 1;
        return route.fulfill({
          status: 409,
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: { error: NO_LOCKERS },
        });
      });

      await login(page, ANA);
      await openTracking(page, id);
      const block = lockerBlock(page);
      const ask = block.getByRole('button', { name: 'Dejar en el armario' });
      await ask.click();

      await expect(block.getByRole('alert')).toHaveText(NO_LOCKERS);
      expect(asked).toBe(1);
      // Sigue activo para volver a intentarlo, sin taquilla y con la entrega igual
      await expect(ask).toBeEnabled();
      await expect(ask).toHaveAccessibleDescription(NO_LOCKERS);
      await expect(block.getByRole('button', { name: 'Ya lo he dejado' })).toHaveCount(0);
      await expect(steps(page).filter({ hasText: 'En el armario' })).toHaveCount(0);
      const after = await tracking(request, ANA, id);
      expect(after.locker).toBeNull();
      expect(after.status).toBe('pending');
    });

    // Errores: sin las fotos del estado confirmadas, y solo en un punto de recogida
    test('sin las fotos confirmadas el botón está desactivado y en domicilio no hay armario', async ({
      page,
      request,
    }) => {
      const noPhotos = await newPaidReservation(request, FRIDGE, 'pickup_point');
      const atHome = await newPaidReservation(request, HOME_ITEM, 'home');
      const ana = auth(await apiToken(request, ANA));

      await login(page, ANA);
      await openTracking(page, noPhotos);
      const block = lockerBlock(page);
      const ask = block.getByRole('button', { name: 'Dejar en el armario' });
      await expect(ask).toBeDisabled();
      await expect(block.getByText(PHOTOS_FIRST)).toBeVisible();
      await expect(ask).toHaveAccessibleDescription(PHOTOS_FIRST);

      const withoutPhotos = await request.post(`${API_URL}/entregas/${noPhotos}/taquilla`, {
        headers: ana,
      });
      expect(withoutPhotos.status()).toBe(409);
      expect(await withoutPhotos.json()).toEqual({ error: PHOTOS_FIRST });
      expect((await tracking(request, ANA, noPhotos)).locker).toBeNull();

      await page.goto(`/entregas/${atHome}`);
      await expect(
        page.getByRole('heading', { level: 1, name: `Entrega de ${HOME_ITEM}` }),
      ).toBeVisible();
      await expect(lockerBlock(page)).toHaveCount(0);
      const home = await request.post(`${API_URL}/entregas/${atHome}/taquilla`, { headers: ana });
      expect(home.status()).toBe(409);
      expect(await home.json()).toEqual({
        error: 'El armario solo está en las entregas en un punto de recogida.',
      });
    });

    // Errores: «Solo el propietario de esa reserva»
    test('solo la propietaria puede pedir la taquilla', async ({ page, request }) => {
      const id = await freeFridgeLocker(request);

      const asRenter = await request.post(`${API_URL}/entregas/${id}/taquilla`, {
        headers: auth(await apiToken(request, BRUNO)),
      });
      expect(asRenter.status()).toBe(403);
      expect(await asRenter.json()).toEqual({
        error: 'Solo el propietario puede dejar el objeto en el armario.',
      });
      const asStranger = await request.post(`${API_URL}/entregas/${id}/taquilla`, {
        headers: auth(await apiToken(request, VECINO)),
      });
      expect(asStranger.status()).toBe(403);
      expect((await tracking(request, ANA, id)).locker).toBeNull();

      await login(page, BRUNO);
      await openTracking(page, id);
      await expect(lockerBlock(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Dejar en el armario' })).toHaveCount(0);
    });

    test('en el móvil (390 px) el armario cabe sin scroll horizontal', async ({
      browser,
      request,
    }) => {
      const id = await freeFridgeLocker(request);
      const page = await pageAs(browser, ANA, { width: 390, height: 844 });
      await openTracking(page, id);
      const block = lockerBlock(page);
      await expect(block.getByRole('button', { name: 'Dejar en el armario' })).toBeVisible();
      expect(await noHorizontalScroll(page)).toBe(true);

      await block.getByRole('button', { name: 'Dejar en el armario' }).click();
      const leave = block.getByRole('button', { name: 'Ya lo he dejado' });
      const release = block.getByRole('button', { name: 'Ya no lo dejaré en el armario' });
      await leave.scrollIntoViewIfNeeded();
      await expect(leave).toBeInViewport({ ratio: 1 });
      await release.scrollIntoViewIfNeeded();
      await expect(release).toBeInViewport({ ratio: 1 });
      expect(await noHorizontalScroll(page)).toBe(true);

      await leave.click();
      const dialog = page.getByRole('dialog', { name: 'Ya lo he dejado' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Sí, ya lo he dejado' })).toBeInViewport();
      expect(await noHorizontalScroll(page)).toBe(true);
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(dialog).toBeHidden();

      await release.click();
      await expect(block.getByRole('button', { name: 'Dejar en el armario' })).toBeVisible();
      await page.context().close();
    });
  });

  // La cancelación gasta la nevera: va la última del fichero
  test.describe('con la nevera dentro del armario (sin reintentos)', () => {
    test.describe.configure({ retries: 0 });

    // Criterio 3 y «Al terminar»
    test('ana lo deja: la entrega muestra «En el armario · taquilla n» y bruno recibe el aviso y la ve', async ({
      browser,
      page,
      request,
    }) => {
      const id = await freeFridgeLocker(request);
      // Puede haber avisos de ejecuciones anteriores (el seed no los borra): cuenta el nuevo
      const before = new Set((await lockerNotices(request, BRUNO, id)).map((notice) => notice.id));

      // bruno tiene su entrega abierta mientras tanto
      const brunoPage = await pageAs(browser, BRUNO);
      await openTracking(brunoPage, id);
      await expect(lockerBlock(brunoPage)).toHaveCount(0);

      await login(page, ANA);
      await openTracking(page, id);
      const block = lockerBlock(page);
      await block.getByRole('button', { name: 'Dejar en el armario' }).click();
      await expect(block.getByText(/^Deja .+ en la taquilla \d+ de .+\.$/)).toBeVisible();
      const { locker } = await tracking(request, ANA, id);
      const number = locker!.number;

      // «Cancelar» en la confirmación no deja nada
      await block.getByRole('button', { name: 'Ya lo he dejado' }).click();
      let dialog = page.getByRole('dialog', { name: 'Ya lo he dejado' });
      await expect(dialog).toContainText(
        `¿Has dejado el objeto en la taquilla ${number}? No se puede deshacer`,
      );
      await expect(dialog).toContainText(
        `bruno recibirá un aviso para recoger «${FRIDGE}» en ${POINT}.`,
      );
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      await expect(dialog).toBeHidden();
      expect((await tracking(request, ANA, id)).locker!.depositedAt).toBeNull();
      await expect(lockerBlock(brunoPage)).toHaveCount(0);

      await block.getByRole('button', { name: 'Ya lo he dejado' }).click();
      dialog = page.getByRole('dialog', { name: 'Ya lo he dejado' });
      await dialog.getByRole('button', { name: 'Sí, ya lo he dejado' }).click();
      await expect(dialog).toBeHidden();

      await expect(
        page.getByText('Listo. Hemos avisado a bruno para que lo recoja.'),
      ).toBeVisible();
      await expect(inLockerStep(page, number)).toBeVisible();
      await expect(inLockerStep(page, number)).toContainText(STEP_TIME);
      await expect(page.getByRole('button', { name: 'Ya lo he dejado' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Ya no lo dejaré en el armario' })).toHaveCount(
        0,
      );
      await expect(page.getByRole('button', { name: 'Dejar en el armario' })).toHaveCount(0);

      // Dejarlo no cambia la máquina de estados (ADR 0006)
      const owner = await tracking(request, ANA, id);
      expect(owner.locker!.depositedAt).not.toBeNull();
      expect(owner.status).toBe('pending');
      expect(owner.reservationStatus).toBe('paid');

      // bruno lo ve sin recargar, con el mismo paso
      await expect(inLockerStep(brunoPage, number)).toBeVisible({ timeout: LIVE_TIMEOUT });
      const renter = await tracking(request, BRUNO, id);
      expect(renter.locker?.number).toBe(number);
      expect(renter.locker?.depositedAt).toBe(owner.locker!.depositedAt);

      // Y le llega el aviso: al pulsarlo va a su entrega
      const notices = (await lockerNotices(request, BRUNO, id)).filter(
        (notice) => !before.has(notice.id),
      );
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({ read: false, link: `/entregas/${id}` });
      // A ana no le llega
      expect(await lockerNotices(request, ANA, id)).toHaveLength(0);

      await brunoPage.goto('/');
      await brunoPage.getByRole('button', { name: /^Notificaciones/ }).click();
      const panel = brunoPage.getByRole('region', { name: 'Notificaciones' });
      await panel
        .getByRole('list', { name: 'Nuevas', exact: true })
        .getByRole('listitem')
        .filter({ hasText: NOTICE })
        .first()
        .getByRole('link')
        .click();
      await expect(brunoPage).toHaveURL(new RegExp(`/entregas/${id}$`));
      await expect(inLockerStep(brunoPage, number)).toContainText(STEP_TIME);
      await expect(brunoPage.getByText(`Recógela en: ${POINT}, ${POINT_ADDRESS}`)).toBeVisible();
      await expect(brunoPage.getByRole('button', { name: 'Ya tengo el objeto' })).toBeEnabled();

      // Una vez dentro, ni pedirla otra vez ni soltarla
      const anaAuth = auth(await apiToken(request, ANA));
      const askAgain = await request.post(`${API_URL}/entregas/${id}/taquilla`, {
        headers: anaAuth,
      });
      expect(askAgain.status()).toBe(409);
      expect(await askAgain.json()).toEqual({ error: 'El objeto ya está en el armario.' });
      const releaseNow = await request.delete(`${API_URL}/entregas/${id}/taquilla`, {
        headers: anaAuth,
      });
      expect(releaseNow.status()).toBe(409);
      expect(await releaseNow.json()).toEqual({
        error: 'El objeto ya está en el armario: ya no se puede cambiar.',
      });
      await brunoPage.context().close();
    });

    // Decisión del 13/12: hasta #591, bruno lo recoge con «Ya tengo el objeto» y la reserva pasa a
    // en curso. La respuesta de la API se simula para no gastar la nevera (ver la cabecera).
    test('con el objeto dentro, «Ya tengo el objeto» deja la reserva en curso', async ({
      page,
      request,
    }) => {
      const id = await ensureFridgeInLocker(request);
      const real = await tracking(request, BRUNO, id);
      expect(real.locker?.depositedAt).toBeTruthy();

      const now = new Date().toISOString();
      const received: Tracking = {
        ...real,
        reservationStatus: 'in_progress',
        status: 'delivered',
        steps: real.steps.map((step) =>
          step.status === 'delivered' ? { ...step, at: now } : step,
        ),
        locker: null,
      };
      let posted = 0;
      await page.route(`**/api/entregas/${id}/recibida`, (route) => {
        posted += 1;
        return route.fulfill({
          status: 200,
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: received,
        });
      });
      await page.route(`**/api/entregas/${id}`, (route) =>
        posted > 0 && route.request().method() === 'GET'
          ? route.fulfill({
              status: 200,
              headers: { 'Access-Control-Allow-Origin': '*' },
              json: received,
            })
          : route.fallback(),
      );

      await login(page, BRUNO);
      await openTracking(page, id);
      await expect(inLockerStep(page, real.locker!.number)).toBeVisible();
      await page.getByRole('button', { name: 'Ya tengo el objeto' }).click();
      const dialog = page.getByRole('dialog', { name: 'Ya tengo el objeto' });
      await dialog.getByRole('button', { name: 'Sí, ya lo tengo' }).click();
      await expect(dialog).toBeHidden();

      expect(posted).toBe(1);
      await expect(page.getByText(/Alquiler: En curso/)).toBeVisible();
      await expect(steps(page).and(page.locator('[aria-current="step"]'))).toContainText(
        'En curso',
      );
      await expect(steps(page).filter({ hasText: 'En el armario' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Ya tengo el objeto' })).toHaveCount(0);
    });

    // Decisión del 13/12: cancelar con el objeto dentro sí se puede, con la penalización de siempre
    // (US-04.05), y ana lo saca con «Recoger del armario» desde «Ver entrega» en «Recibidas»
    test('bruno cancela con la nevera dentro y ana la recoge del armario', async ({
      page,
      request,
    }) => {
      await ensureFridgeInLocker(request);
      const reservation = await fridgeReservation(request, ['paid']);
      const { id } = reservation;
      const { locker } = await tracking(request, ANA, id);
      expect(locker?.depositedAt).toBeTruthy();
      const number = locker!.number;

      // La penalización de US-04.05 según los días que faltan
      const daysLeft = Math.round(
        (Date.parse(reservation.startDate.slice(0, 10)) - Date.parse(todayInSpain())) / DAY_MS,
      );
      const percent = daysLeft < 3 ? 100 : daysLeft <= 7 ? 35 : 0;
      const penalty = (FRIDGE_RENT * percent) / 100;

      await login(page, BRUNO);
      const sent = await openCardWithDelivery(page, 'Enviadas', id);
      const dates = ((await sent.locator('.reservation-card-dates').textContent()) ?? '').trim();
      await sent.getByRole('button', { name: 'Cancelar reserva' }).click();
      const cancelDialog = page.getByRole('dialog');
      await expect(
        cancelDialog.getByRole('heading', { name: '¿Cancelar la reserva?' }),
      ).toBeVisible();
      if (percent > 0) {
        await expect(cancelDialog).toContainText(
          new RegExp(
            `compensarás a ana con el ${percent}\\s% del alquiler \\(${euros(penalty)}\\)`,
          ),
        );
      }
      await cancelDialog.getByRole('button', { name: 'Cancelar reserva' }).click();
      await expect(cancelDialog).toBeHidden();
      // Cancelada, la tarjeta de bruno ya no lleva «Ver entrega»: se busca por sus fechas
      const cancelledSent = fridgeCard(page, 'Enviadas', dates);
      await expect(cancelledSent.locator('.reservation-card-status')).toHaveText('Cancelada');
      await expect(cancelledSent.locator('.reservation-cancellation')).toContainText(
        'La cancelaste tú el',
      );
      const cancelled = (await myReservations(request, BRUNO)).sent.find(
        (candidate) => candidate.id === id,
      );
      expect(cancelled?.status).toBe('cancelled');

      // bruno ya no ve la taquilla
      expect((await tracking(request, BRUNO, id)).locker).toBeNull();
      await openTracking(page, id);
      await expect(page.getByRole('status').filter({ hasText: CANCELLED })).toBeVisible();
      await expect(page.getByText(/taquilla/i)).toHaveCount(0);

      // ana llega desde «Recibidas»: la cancelada con el objeto dentro tiene «Ver entrega»
      const { received } = await myReservations(request, ANA);
      expect(received.find((candidate) => candidate.id === id)?.lockerToCollect).toBe(true);
      await login(page, ANA);
      const card = await openCardWithDelivery(page, 'Recibidas', id);
      await expect(card).toContainText('Cancelada');
      await card.getByRole('link', { name: 'Ver entrega' }).click();
      await expect(page).toHaveURL(new RegExp(`/entregas/${id}$`));
      await expect(page.getByRole('status').filter({ hasText: CANCELLED })).toBeVisible();

      const collect = lockerBlock(page, 'Recoger del armario');
      await expect(collect).toContainText(`${FRIDGE} sigue en la taquilla ${number} de ${POINT}.`);
      await expect(collect).toContainText(POINT_ADDRESS);
      await collect.getByRole('button', { name: 'Ya lo he recogido' }).click();
      const dialog = page.getByRole('dialog', { name: 'Ya lo he recogido' });
      await expect(dialog).toContainText(
        `¿Has recogido el objeto de la taquilla ${number}? No se puede deshacer`,
      );
      await expect(dialog).toContainText('La taquilla quedará libre para otra persona.');
      await dialog.getByRole('button', { name: 'Sí, ya lo he recogido' }).click();
      await expect(dialog).toBeHidden();

      await expect(page.getByText(`Listo. La taquilla ${number} ya está libre.`)).toBeVisible();
      await expect(lockerBlock(page, 'Recoger del armario')).toHaveCount(0);
      expect((await tracking(request, ANA, id)).locker).toBeNull();

      // Ya no queda nada que recoger: la tarjeta deja de llevar «Ver entrega»
      const after = (await myReservations(request, ANA)).received.find(
        (candidate) => candidate.id === id,
      );
      expect(after?.lockerToCollect).toBe(false);
      await page.goto('/mis-solicitudes');
      const cancelledCard = fridgeCard(page, 'Recibidas', dates);
      await cancelledCard.getByRole('button', { name: new RegExp(FRIDGE) }).click();
      await expect(cancelledCard.locator('.reservation-card-status')).toHaveText('Cancelada');
      await expect(
        page.getByRole('region', { name: 'Recibidas' }).locator(`a[href="/entregas/${id}"]`),
      ).toHaveCount(0);
    });
  });
});
