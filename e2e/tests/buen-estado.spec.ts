// Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 11/12/2026
/**
 * US-09.05 Marcar que el objeto ha vuelto en buen estado (issue #460) · tests e2e de la tarea #516
 *
 * Datos: la trona del seed pertenece a ana, está alquilada por bruno, fue devuelta ayer y tiene la
 * fianza cobrada. Los casos que no se pueden son la carpa («En curso»), las palomitas de bruno
 * (devuelta hace días y sin fianza) y un alquiler pagado que todavía no ha empezado, creado por
 * la API con el cortacésped de ana y una fecha dentro de 6 a 7 años. «Pasadas las 48 h» lo cubre
 * backend/tests/api/goodCondition.test.ts.
 *
 * El último test cambia la BD: en local, `npm run db:seed` antes de repetirlo. El último test
 * libera la trona de verdad; los demás nunca hacen un POST de buen estado que funcione. El error
 * se simula con page.route porque la pasarela simulada no falla por sí sola.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const TRONA = 'Trona de viaje plegable';
const CARPA = 'Carpa plegable 3x3 para fiestas';
const PALOMITAS = 'Máquina de palomitas';
const CORTECESPED = 'Cortacésped eléctrico';

type Credentials = typeof ANA;
type Notice = {
  type: string;
  message: string;
  reservationId: string;
  read: boolean;
};
type Reservation = {
  id: string;
  status: string;
  item: { title: string };
  incident: unknown;
  canMarkGoodCondition: boolean;
  canOpenIncident: boolean;
  depositStatus: string | null;
  startDate: string;
  endDate: string;
};

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function login(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.evaluate(() => window.localStorage.clear());
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

async function apiToken(request: APIRequestContext, user: Credentials): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function reservations(
  request: APIRequestContext,
  token: string,
): Promise<{ sent: Reservation[]; received: Reservation[] }> {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()) as { sent: Reservation[]; received: Reservation[] };
}

function card(page: Page, section: 'Enviadas' | 'Recibidas', title: string): Locator {
  return page
    .getByRole('region', { name: section })
    .locator('.reservation-card')
    .filter({ has: page.locator('.reservation-card-title', { hasText: title }) })
    .first();
}

// Tarea #759: la tarjeta tiene que quedar desplegada antes de seguir. Si no lo está (un clic que se
// pierde mientras la página termina de pintar), se vuelve a pulsar; con retries: 0 en «cambia la BD»,
// un solo clic perdido tumbaba el test. Generado con asistencia de IA – revisado por Alex Matos, 14/12/2026
async function openCard(page: Page, section: 'Enviadas' | 'Recibidas', title: string) {
  await page.goto('/mis-solicitudes');
  const reservation = card(page, section, title);
  const toggle = reservation.locator('.reservation-card-toggle');
  await expect(async () => {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true', { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  return reservation;
}

// Pulsa `button` hasta que `opened` esté visible (el formulario o la ventana), sin volver a pulsar
// si ya se abrió. Tarea #759; generado con asistencia de IA – revisado por Alex Matos, 14/12/2026
async function clickUntilVisible(button: Locator, opened: Locator) {
  await expect(async () => {
    if (!(await opened.isVisible())) await button.click({ timeout: 2_000 });
    await expect(opened).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
}

async function findReservation(
  request: APIRequestContext,
  token: string,
  title: string,
  section: 'sent' | 'received',
): Promise<Reservation> {
  const all = await reservations(request, token);
  const reservation = all[section].find((candidate) => candidate.item.title === title);
  expect(reservation, `Alquiler de «${title}»`).toBeTruthy();
  return reservation as Reservation;
}

async function myNotifications(
  request: APIRequestContext,
  token: string,
): Promise<{ unreadCount: number; notifications: Notice[] }> {
  const response = await request.get(`${API_URL}/notificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()) as { unreadCount: number; notifications: Notice[] };
}

function bell(page: Page): Locator {
  return page.getByRole('button', { name: /^Notificaciones/ });
}

async function itemId(request: APIRequestContext, title: string): Promise<string> {
  const response = await request.get(`${API_URL}/objetos`, { params: { q: title } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: { id: string; title: string }[] };
  const item = body.items.find((candidate) => candidate.title === title);
  expect(item, `Falta «${title}» en el seed`).toBeTruthy();
  return item?.id as string;
}

function todayInSpain(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

async function createPaidOutOfTimeReservation(request: APIRequestContext): Promise<Reservation> {
  const brunoToken = await apiToken(request, BRUNO);
  const anaToken = await apiToken(request, ANA);
  const item = await itemId(request, CORTECESPED);
  let reservationId: string | null = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const startDate = addDays(todayInSpain(), 6 * 365 + Math.floor(Math.random() * 365));
    const created = await request.post(`${API_URL}/reservas`, {
      headers: auth(brunoToken),
      data: {
        itemId: item,
        startDate,
        endDate: startDate,
        deliveryMode: 'home',
        confirmationTokenId: 'ctoken_simulado',
      },
    });
    if (created.status() === 409) continue;
    expect(created.status()).toBe(201);
    reservationId = ((await created.json()) as { id: string }).id;
    break;
  }

  expect(reservationId, 'Reserva libre para el Cortacésped tras cinco intentos').toBeTruthy();
  const accepted = await request.post(`${API_URL}/reservas/${reservationId}/aceptar`, {
    headers: auth(anaToken),
  });
  expect(accepted.status()).toBe(200);

  const all = await reservations(request, anaToken);
  const reservation = all.received.find((candidate) => candidate.id === reservationId);
  expect(reservation).toBeTruthy();
  return reservation as Reservation;
}

test.describe('US-09.05 Marcar que el objeto ha vuelto en buen estado', () => {
  // Criterio 1
  test('la trona permite a ana liberarla y no muestra el control a bruno', async ({
    browser,
    request,
  }) => {
    const anaToken = await apiToken(request, ANA);
    const trona = await findReservation(request, anaToken, TRONA, 'received');
    expect(trona).toMatchObject({
      status: 'finished',
      depositStatus: 'collected',
      canMarkGoodCondition: true,
      canOpenIncident: true,
      incident: null,
    });

    const anaContext = await browser.newContext();
    const anaPage = await anaContext.newPage();
    await login(anaPage, ANA);
    const received = await openCard(anaPage, 'Recibidas', TRONA);
    await expect(received.locator('.reservation-card-status')).toHaveText('Finalizada');
    await expect(received.locator('.reservation-deposit')).toHaveText('Fianza: Retenida');
    await expect(received.getByRole('button', { name: 'Ha vuelto en buen estado' })).toBeVisible();
    await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toBeVisible();
    await anaContext.close();

    const brunoContext = await browser.newContext();
    const brunoPage = await brunoContext.newPage();
    await login(brunoPage, BRUNO);
    const sent = await openCard(brunoPage, 'Enviadas', TRONA);
    await expect(sent.locator('.reservation-deposit')).toHaveText('Fianza: Retenida');
    await expect(sent.getByRole('button', { name: 'Ha vuelto en buen estado' })).toHaveCount(0);
    await expect(sent.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);
    await brunoContext.close();
  });

  // Criterio 4 y permisos
  test('rechaza los casos que no se pueden y los identificadores no encontrados', async ({
    page,
    request,
  }) => {
    const anaToken = await apiToken(request, ANA);
    const brunoToken = await apiToken(request, BRUNO);

    const trona = await findReservation(request, anaToken, TRONA, 'received');
    const forbidden = await request.post(`${API_URL}/reservas/${trona.id}/buen-estado`, {
      headers: auth(brunoToken),
    });
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: 'Solo el propietario puede decir que el objeto ha vuelto en buen estado.',
    });

    const carpa = await findReservation(request, anaToken, CARPA, 'received');
    expect(carpa).toMatchObject({ status: 'in_progress', canMarkGoodCondition: false });
    const carpaResponse = await request.post(`${API_URL}/reservas/${carpa.id}/buen-estado`, {
      headers: auth(anaToken),
    });
    expect(carpaResponse.status()).toBe(409);
    expect(await carpaResponse.json()).toEqual({
      error:
        'Solo puedes marcarlo con el alquiler finalizado hace menos de 48 h, sin incidencia y con la fianza sin liberar.',
    });

    const paid = await createPaidOutOfTimeReservation(request);
    expect(paid.canMarkGoodCondition).toBe(false);
    const paidResponse = await request.post(`${API_URL}/reservas/${paid.id}/buen-estado`, {
      headers: auth(anaToken),
    });
    expect(paidResponse.status()).toBe(409);
    expect(await paidResponse.json()).toEqual({
      error:
        'Solo puedes marcarlo con el alquiler finalizado hace menos de 48 h, sin incidencia y con la fianza sin liberar.',
    });

    const palomitas = await findReservation(request, brunoToken, PALOMITAS, 'received');
    expect(palomitas).toMatchObject({
      status: 'finished',
      canMarkGoodCondition: false,
    });
    const palomitasResponse = await request.post(
      `${API_URL}/reservas/${palomitas.id}/buen-estado`,
      { headers: auth(brunoToken) },
    );
    expect(palomitasResponse.status()).toBe(409);
    expect(await palomitasResponse.json()).toEqual({
      error:
        'Solo puedes marcarlo con el alquiler finalizado hace menos de 48 h, sin incidencia y con la fianza sin liberar.',
    });

    for (const id of [
      '00000000-0000-4000-8000-000000000000',
      'no-existe',
    ]) {
      const notFound = await request.post(`${API_URL}/reservas/${id}/buen-estado`, {
        headers: auth(anaToken),
      });
      expect(notFound.status()).toBe(404);
      expect(await notFound.json()).toEqual({
        error: 'No hemos encontrado este alquiler.',
      });
    }

    await login(page, ANA);
    const carpaCard = await openCard(page, 'Recibidas', CARPA);
    await expect(carpaCard.locator('.reservation-card-status')).toHaveText('En curso');
    await expect(carpaCard.getByRole('button', { name: 'Ha vuelto en buen estado' })).toHaveCount(0);

    const tronaAfter = await findReservation(request, anaToken, TRONA, 'received');
    expect(tronaAfter).toMatchObject({
      depositStatus: 'collected',
      canMarkGoodCondition: true,
    });
  });

  // Error
  test('el error de pasarela permite volver y reintentar sin liberar la fianza', async ({
    page,
    request,
  }) => {
    await login(page, ANA);
    const anaToken = await apiToken(request, ANA);
    const trona = await findReservation(request, anaToken, TRONA, 'received');
    const received = await openCard(page, 'Recibidas', TRONA);
    await received.getByRole('button', { name: 'Ha vuelto en buen estado' }).click();

    const dialog = page.getByRole('dialog', { name: '¿Ha vuelto en buen estado?' });
    await expect(dialog).toBeVisible();
    const [startYear, startMonth, startDay] = trona.startDate.slice(0, 10).split('-').map(Number);
    const [endYear, endMonth, endDay] = trona.endDate.slice(0, 10).split('-').map(Number);
    const dayFormatter = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' });
    const start = dayFormatter.format(new Date(startYear, startMonth - 1, startDay));
    const end = dayFormatter.format(new Date(endYear, endMonth - 1, endDay));
    await expect(dialog.getByText(`${TRONA} · del ${start} al ${end}`)).toBeVisible();
    await expect(
      dialog.getByText(
        '¿Ha vuelto en buen estado? Se liberará la fianza y ya no podrás abrir una incidencia.',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Volver' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(received.locator('.reservation-deposit')).toHaveText('Fianza: Retenida');

    await page.route(`**/api/reservas/${trona.id}/buen-estado`, async (route) => {
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({
          error: 'No se ha podido liberar la fianza. Inténtalo de nuevo.',
        }),
      });
    });

    await received.getByRole('button', { name: 'Ha vuelto en buen estado' }).click();
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole('button', { name: 'Ha vuelto en buen estado', exact: true })
      .click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'No se ha podido liberar la fianza. Inténtalo de nuevo.',
    );
    await expect(
      dialog.getByRole('button', { name: 'Ha vuelto en buen estado', exact: true }),
    ).toBeEnabled();
    await dialog.getByRole('button', { name: 'Volver' }).click();

    await expect(received.locator('.reservation-deposit')).toHaveText('Fianza: Retenida');
    await expect(received.getByRole('button', { name: 'Ha vuelto en buen estado' })).toBeVisible();
    await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toBeVisible();
    expect((await findReservation(request, anaToken, TRONA, 'received')).depositStatus).toBe(
      'collected',
    );
    expect(
      (await findReservation(request, anaToken, TRONA, 'received')).canMarkGoodCondition,
    ).toBe(true);
  });

  // Criterios 2 y 3, y el aviso. Cambia la BD: en local, `npm run db:seed` antes de repetirlo.
  test.describe('cambia la BD', () => {
    test.describe.configure({ retries: 0 });
    test('libera la fianza, impide la incidencia y avisa a bruno', async ({
      browser,
      page,
      request,
    }) => {
      const anaToken = await apiToken(request, ANA);
      const brunoToken = await apiToken(request, BRUNO);
      const before = await myNotifications(request, brunoToken);
      const trona = await findReservation(request, anaToken, TRONA, 'received');

      await login(page, ANA);
      const received = await openCard(page, 'Recibidas', TRONA);
      const dialog = page.getByRole('dialog', { name: '¿Ha vuelto en buen estado?' });
      await clickUntilVisible(
        received.getByRole('button', { name: 'Ha vuelto en buen estado' }),
        dialog,
      );
      await dialog
        .getByRole('button', { name: 'Ha vuelto en buen estado', exact: true })
        .click();

      await expect(dialog).toHaveCount(0);
      await expect(received.locator('.reservation-deposit')).toHaveText('Fianza: Devuelta');
      await expect(received.getByRole('button', { name: 'Ha vuelto en buen estado' })).toHaveCount(0);
      await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);

      const reopened = await openCard(page, 'Recibidas', TRONA);
      await expect(reopened.locator('.reservation-deposit')).toHaveText('Fianza: Devuelta');
      await expect(reopened.getByRole('button', { name: 'Ha vuelto en buen estado' })).toHaveCount(0);
      await expect(reopened.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);

      const afterAna = await findReservation(request, anaToken, TRONA, 'received');
      expect(afterAna).toMatchObject({
        depositStatus: 'returned',
        canMarkGoodCondition: false,
        canOpenIncident: false,
        incident: null,
      });

      const again = await request.post(`${API_URL}/reservas/${trona.id}/buen-estado`, {
        headers: auth(anaToken),
      });
      expect(again.status()).toBe(409);
      expect(await again.json()).toEqual({
        error:
          'Solo puedes marcarlo con el alquiler finalizado hace menos de 48 h, sin incidencia y con la fianza sin liberar.',
      });

      const incident = await request.post(`${API_URL}/reservas/${trona.id}/incidencia`, {
        headers: auth(anaToken),
        data: { type: 'damage', description: 'Descripción válida' },
      });
      expect(incident.status()).toBe(409);
      expect(await incident.json()).toEqual({
        error:
          'Solo se puede abrir una incidencia con el alquiler en curso o en las 48 h siguientes a la devolución.',
      });
      expect(
        (await findReservation(request, anaToken, TRONA, 'received')).incident,
      ).toBeNull();

      const afterBruno = await myNotifications(request, brunoToken);
      expect(afterBruno.unreadCount).toBe(before.unreadCount + 1);
      expect(afterBruno.notifications[0]).toMatchObject({
        type: 'deposit_released',
        message:
          'ana ha confirmado que Trona de viaje plegable ha vuelto en buen estado. Te hemos devuelto la fianza.',
        reservationId: trona.id,
        read: false,
      });

      const brunoContext = await browser.newContext();
      const brunoPage = await brunoContext.newPage();
      await login(brunoPage, BRUNO);
      const sent = await openCard(brunoPage, 'Enviadas', TRONA);
      await expect(sent.locator('.reservation-deposit')).toHaveText('Fianza: Devuelta');
      await expect(bell(brunoPage)).toHaveAccessibleName(
        `Notificaciones, ${afterBruno.unreadCount} sin leer`,
      );
      await bell(brunoPage).click();
      const panel = brunoPage.getByRole('region', { name: 'Notificaciones' });
      await expect(panel).toBeVisible();
      const first = panel
        .getByRole('list', { name: 'Nuevas', exact: true })
        .getByRole('listitem')
        .first();
      await expect(first).toContainText(
        'ana ha confirmado que Trona de viaje plegable ha vuelto en buen estado. Te hemos devuelto la fianza.',
      );
      await brunoContext.close();
    });
  });
});
