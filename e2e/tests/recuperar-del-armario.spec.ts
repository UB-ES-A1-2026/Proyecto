// Tarea #773: e2e de US-05.09. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import {
  test,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';

/**
 * US-05.09 Recuperar mi objeto del armario con el código QR (issue #593) · tests e2e de la tarea #773
 * Casos CP-QRV-01..05 de docs/testing.md, adaptados al bug #738: el alquiler ya está «Finalizada»
 * cuando bruno deja el objeto, así que abrir la taquilla solo la libera y avisa a bruno.
 *
 * Datos del seed (backend/prisma/demoData.ts, #679), que solo usa este e2e: el «Saco de dormir de
 * plumas» de ana, que bruno devolvió en la taquilla 1 de la «Biblioteca Poblenou - Manuel Arranz»
 * (alquiler «Finalizada», sin código). En ese punto solo hay otra reserva, rechazada y sin taquillas.
 *
 * - Los casos van en orden. CP-QRV-05 abre la taquilla y gasta el saco: va al final y sin
 *   reintentos. Para repetir el fichero, `npm run db:seed`; si no, el spec lo dice al empezar.
 * - El límite de intentos de la pantalla del armario va por IP y armario, y se guarda en la BD
 *   (`intento_armario`) durante 10 minutos. Con `trust proxy` = 1, la IP es la última de
 *   `X-Forwarded-For`, así que cada test escribe en el armario desde una IP inventada propia.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD };
type User = typeof ANA;

const ITEM = 'Saco de dormir de plumas';
const POINT = 'Biblioteca Poblenou - Manuel Arranz';
// La mochila de US-05.07 (otro punto): su código es de la ida, no de esta vuelta
const BACKPACK = 'Mochila de trekking de 40 litros';
const INVALID = 'Este código no es válido.';
const NOT_OWNER = 'Solo el propietario puede ver el código del armario.';
const STILL_INSIDE = 'El objeto está en el armario: ábrelo con tu código.';
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
// Como en el seguimiento (US-05.02): lo que hace una persona le llega a la otra sin recargar
const LIVE_TIMEOUT = 10_000;

type LockerCode = {
  code: string;
  expiresAt: string;
  locker: { number: number; pickupPoint: { id: string; name: string; address: string } };
};
type Reservation = { id: string; status: string; item: { title: string } };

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
  return ((await response.json()) as { token: string }).token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Una IP inventada para cada test (red 10.x, que no es la de nadie)
function fakeIp(): string {
  const octet = () => Math.floor(Math.random() * 254) + 1;
  return `10.${octet()}.${octet()}.${octet()}`;
}

// Todo lo que la pantalla del armario pide a la API desde este contexto sale con esa IP
async function kioskFromIp(context: BrowserContext, ip: string) {
  await context.route(`${API_URL}/armarios/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }),
  );
}

async function reservations(request: APIRequestContext, user: User) {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as { sent: Reservation[]; received: Reservation[] };
}

async function trackingOf(request: APIRequestContext, user: User) {
  const response = await request.get(`${API_URL}/entregas/${reservationId}`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as {
    reservationStatus: string;
    locker: { number: number; depositedAt: string | null } | null;
  };
}

async function openTracking(page: Page) {
  await page.goto(`/entregas/${reservationId}`);
  await expect(page.getByRole('heading', { level: 1, name: `Entrega de ${ITEM}` })).toBeVisible();
}

function collectBlock(page: Page) {
  return page.getByRole('region', { name: 'Recoger del armario' });
}

function step(page: Page, text: string) {
  return page.locator('.tracking-steps li', { hasText: text });
}

// Pulsa el botón del bloque y devuelve el código que ha generado la API
async function generateCode(page: Page, button: string): Promise<LockerCode> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.url().endsWith(`/entregas/${reservationId}/taquilla/codigo`) &&
        candidate.request().method() === 'POST',
    ),
    collectBlock(page).getByRole('button', { name: button }).click(),
  ]);
  expect(response.status()).toBe(200);
  const generated = (await response.json()) as LockerCode;
  await expect(collectBlock(page).locator('.locker-code-text')).toHaveText(generated.code);
  return generated;
}

async function openKiosk(context: BrowserContext, pointId: string): Promise<Page> {
  await kioskFromIp(context, fakeIp());
  const kiosk = await context.newPage();
  await kiosk.goto(`/armario/${pointId}`);
  await expect(kiosk.getByRole('heading', { level: 1, name: `Armario de ${POINT}` })).toBeVisible();
  return kiosk;
}

async function typeCode(kiosk: Page, code: string) {
  await kiosk.getByLabel('Código').fill(code);
  await kiosk.getByRole('button', { name: 'Abrir taquilla' }).click();
}

let reservationId: string;
let lockerNumber: number;
let pointAddress: string;
let backpackId: string | undefined;
let backpackStatus: string | undefined;

// Cambia datos (CP-QRV-05 abre la taquilla y gasta el saco) y comparten estado: en orden y sin
// reintentos, porque un reintento ya no tendría el saco dentro. Generado con asistencia de IA – revisado por Alex, 14/12/2026
test.describe.configure({ mode: 'serial', retries: 0 });

test.beforeAll(async ({ request }) => {
  const { received } = await reservations(request, ANA);
  const sack = received.find((reservation) => reservation.item.title === ITEM);
  expect(sack, `No está el alquiler del ${ITEM}: ejecuta \`npm run db:seed\``).toBeTruthy();
  reservationId = sack!.id;
  const { locker, reservationStatus } = await trackingOf(request, ANA);
  expect(
    locker?.depositedAt,
    'El saco tiene que estar dentro del armario: ejecuta `npm run db:seed` antes de repetir este spec',
  ).toBeTruthy();
  expect(reservationStatus).toBe('finished');
  lockerNumber = locker!.number;

  const { sent } = await reservations(request, BRUNO);
  const backpack = sent.find((reservation) => reservation.item.title === BACKPACK);
  backpackId = backpack?.id;
  backpackStatus = backpack?.status;
});

test.describe('US-05.09 Recuperar mi objeto del armario con el código QR', () => {
  // Criterio 1: con el objeto devuelto dentro, el propietario ve dónde está y cómo sacarlo
  test('[CP-QRV-01] ana ve «Recoger del armario» con la taquilla 1 y «Mostrar el código», sin «Ya lo he recogido»', async ({
    page,
    request,
  }) => {
    const points = (await (await request.get(`${API_URL}/armarios`)).json()) as {
      name: string;
      address: string;
    }[];
    pointAddress = points.find((point) => point.name === POINT)!.address;

    await login(page, ANA);
    await page.goto('/mis-solicitudes');
    const card = page
      .getByRole('region', { name: 'Recibidas' })
      .locator('.reservation-card')
      .filter({ hasText: ITEM });
    await card.getByRole('button', { name: new RegExp(ITEM) }).click();
    await card.getByRole('link', { name: 'Ver entrega' }).click();
    await expect(page).toHaveURL(new RegExp(`/entregas/${reservationId}$`));

    expect(lockerNumber).toBe(1);
    const block = collectBlock(page);
    await expect(block).toContainText(`${ITEM} está en la taquilla ${lockerNumber} de ${POINT}.`);
    await expect(block).toContainText(pointAddress);
    await expect(block).toContainText(
      'Para abrirla, enseña el código QR o escribe el código en la pantalla del armario.',
    );
    await expect(block.getByRole('button', { name: 'Mostrar el código' })).toBeEnabled();
    // Bug #738: el alquiler ya está «Finalizada» y el objeto sigue dentro
    await expect(step(page, `Devuelto en el armario · taquilla ${lockerNumber}`)).toBeVisible();
    await expect(page.locator('.tracking-steps li').last()).toContainText(/Finalizada \(hecho\)/);
    await expect(page.getByRole('button', { name: 'Ya lo he recogido' })).toHaveCount(0);
  });

  // Error: el código de la vuelta es solo del propietario
  test('[CP-QRV-02] bruno (arrendatario) no ve el bloque y ni él ni un rider reciben el código: 403', async ({
    page,
    request,
  }) => {
    await login(page, BRUNO);
    await openTracking(page);
    await expect(collectBlock(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mostrar el código' })).toHaveCount(0);

    const renter = await request.post(`${API_URL}/entregas/${reservationId}/taquilla/codigo`, {
      headers: auth(await apiToken(request, BRUNO)),
    });
    expect(renter.status()).toBe(403);
    expect(await renter.json()).toEqual({ error: NOT_OWNER });

    // dani es rider, pero no participa en esta entrega (es en el armario, sin rider)
    const rider = await request.post(`${API_URL}/entregas/${reservationId}/taquilla/codigo`, {
      headers: auth(await apiToken(request, DANI)),
    });
    expect(rider.status()).toBe(403);
    const anonymous = await request.post(`${API_URL}/entregas/${reservationId}/taquilla/codigo`);
    expect(anonymous.status()).toBe(401);
  });

  // Error: con el objeto dentro, «recogida» ya no vale; hay que abrir con el código
  test('[CP-QRV-03] «recogida» con el objeto dentro da 409 y no lo saca', async ({ request }) => {
    const response = await request.post(`${API_URL}/entregas/${reservationId}/taquilla/recogida`, {
      headers: auth(await apiToken(request, ANA)),
    });
    expect(response.status()).toBe(409);
    expect(await response.json()).toEqual({ error: STILL_INSIDE });
    const state = await trackingOf(request, ANA);
    expect(state.reservationStatus).toBe('finished');
    expect(state.locker?.depositedAt).toBeTruthy();
  });

  // Criterio 3: un código nuevo invalida el anterior, y un código de la ida no abre la vuelta
  test('[CP-QRV-04] «Pedir otro código» sustituye al anterior y el código de otra entrega tampoco abre', async ({
    page,
    request,
  }) => {
    await login(page, ANA);
    await openTracking(page);
    const first = await generateCode(page, 'Mostrar el código');
    expect(first.code).toMatch(CODE_PATTERN);
    expect(first.locker.number).toBe(lockerNumber);
    expect(first.locker.pickupPoint.name).toBe(POINT);
    await expect(
      collectBlock(page).getByRole('img', {
        name: `Código QR para abrir la taquilla ${lockerNumber}`,
      }),
    ).toBeVisible();
    // Bug #738: ya «Finalizada», las 48 h cuentan desde que bruno lo dejó
    await expect(collectBlock(page)).toContainText(
      'El alquiler ya está «Finalizada»: las 48 h para revisar cómo ha vuelto cuentan desde que lo dejaron.',
    );
    const second = await generateCode(page, 'Pedir otro código');
    expect(second.code).not.toBe(first.code);

    const kiosk = await openKiosk(page.context(), second.locker.pickupPoint.id);
    await typeCode(kiosk, first.code);
    await expect(kiosk.getByRole('alert')).toHaveText(INVALID);

    // Un código de la ida de otra entrega (la mochila de bruno, US-05.07) no abre esta taquilla.
    // Sin la mochila (otro spec ya la gastó) no hay código que probar.
    if (backpackId) {
      const outbound = await request.post(`${API_URL}/entregas/${backpackId}/taquilla/codigo`, {
        headers: auth(await apiToken(request, BRUNO)),
      });
      // Solo se omite con 409 o 404 (la mochila ya no está para abrir). Con la suite entera,
      // recoger-con-qr ya la ha recogido («En curso») y bruno, que no es el propietario, recibe 403.
      // Con un 5xx u otro error el test falla.
      if (outbound.status() === 200) {
        const { code } = (await outbound.json()) as LockerCode;
        await typeCode(kiosk, code);
        await expect(kiosk.getByRole('alert')).toHaveText(INVALID);
      } else {
        const omitted = backpackStatus === 'paid' ? [404, 409] : [403, 404, 409];
        expect(omitted).toContain(outbound.status());
      }
    }
    // Nada se ha abierto
    const state = await trackingOf(request, ANA);
    expect(state.locker?.depositedAt).toBeTruthy();
  });

  // Gasta el saco: al final (el describe ya va sin reintentos)
  // Criterio 4 y «Al terminar»: abrir libera la taquilla, avisa a bruno y el código ya no vale
  test('[CP-QRV-05] el código bueno abre la taquilla, la entrega de ana lo refleja sin recargar y bruno recibe el aviso', async ({
    page,
    browser,
    request,
  }) => {
    await login(page, ANA);
    await openTracking(page);
    const generated = await generateCode(page, 'Mostrar el código');

    // La pantalla del armario es otra máquina: sin sesión
    const kioskContext = await browser.newContext();
    const kiosk = await openKiosk(kioskContext, generated.locker.pickupPoint.id);
    await typeCode(kiosk, generated.code.toLowerCase().replace('-', ' '));
    await expect(
      kiosk.getByRole('heading', { level: 1, name: `Taquilla ${lockerNumber} abierta` }),
    ).toBeVisible();
    await expect(kiosk.getByText('Recoge el objeto y cierra la puerta.')).toBeVisible();

    // ana lo ve sin recargar: el bloque desaparece y la entrega sigue «Finalizada» (bug #738)
    await expect(collectBlock(page)).toHaveCount(0, { timeout: LIVE_TIMEOUT });
    await expect(page.locator('.tracking-steps li').last()).toContainText(/Finalizada \(hecho\)/);
    const state = await trackingOf(request, ANA);
    expect(state.reservationStatus).toBe('finished');
    expect(state.locker).toBeNull();

    // bruno tiene el aviso
    const notices = await request.get(`${API_URL}/notificaciones`, {
      headers: auth(await apiToken(request, BRUNO)),
    });
    expect(notices.status()).toBe(200);
    const { notifications } = (await notices.json()) as {
      notifications: { reservationId: string; message: string }[];
    };
    expect(notifications).toContainEqual(
      expect.objectContaining({ reservationId, message: `ana ya ha recogido ${ITEM}` }),
    );

    // «Terminar» deja la pantalla lista para la siguiente persona y el código ya no vale
    await kiosk.getByRole('button', { name: 'Terminar' }).click();
    await typeCode(kiosk, generated.code);
    await expect(kiosk.getByRole('alert')).toHaveText(INVALID);
    await kioskContext.close();

    // Y ana ya no puede pedir otro: no queda nada dentro
    const again = await request.post(`${API_URL}/entregas/${reservationId}/taquilla/codigo`, {
      headers: auth(await apiToken(request, ANA)),
    });
    expect(again.status()).toBe(409);
  });
});
