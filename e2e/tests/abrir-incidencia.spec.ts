// Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 10/12/2026
/**
 * US-09.01 Abrir una incidencia como propietario (issue #76) · tests e2e de la tarea #512
 *
 * Datos: la carpa plegable del seed pertenece a ana, está alquilada por bruno, «En curso» desde
 * ayer y con la fianza cobrada. También se crea por API un alquiler pagado fuera de plazo para
 * comprobar el criterio de 48 horas. El aviso de bruno se compara de forma relativa con su estado
 * anterior.
 *
 * El último test cambia la BD: en local, `npm run db:seed` antes de repetir el spec.
 * Criterio 5 pendiente: la incidencia en el panel del admin se implementará en US-11.04 (#517).
 */
import { test, expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
// No es de ninguna reserva: para el 403 (US-09.04, #642).
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const CARPA = 'Carpa plegable 3x3 para fiestas';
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
  canOpenIncident: boolean;
  depositStatus: string | null;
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
    .filter({ has: page.locator('.reservation-card-title', { hasText: title }) });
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

async function carpa(
  request: APIRequestContext,
  token: string,
  section: 'sent' | 'received',
): Promise<Reservation> {
  const all = await reservations(request, token);
  const reservation = all[section].find((candidate) => candidate.item.title === CARPA);
  expect(reservation, `Alquiler de «${CARPA}»`).toBeTruthy();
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

test.describe('US-09.01 Abrir una incidencia como propietario', () => {
  // Criterio 1. Desde US-09.04 (#624) bruno, como arrendatario, también ve el botón; no se pulsa
  // porque la carpa es de este spec.
  test('la carpa permite abrir incidencia a ana y a bruno', async ({ browser, request }) => {
    const anaToken = await apiToken(request, ANA);
    const reservation = await carpa(request, anaToken, 'received');
    expect(reservation.status).toBe('in_progress');
    expect(reservation.canOpenIncident).toBe(true);
    expect(reservation.incident).toBeNull();

    const anaContext = await browser.newContext();
    const anaPage = await anaContext.newPage();
    await login(anaPage, ANA);
    const received = await openCard(anaPage, 'Recibidas', CARPA);
    await expect(received.locator('.reservation-card-status')).toHaveText('En curso');
    await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toBeVisible();
    await anaContext.close();

    const brunoContext = await browser.newContext();
    const brunoPage = await brunoContext.newPage();
    await login(brunoPage, BRUNO);
    const sent = await openCard(brunoPage, 'Enviadas', CARPA);
    await expect(sent.locator('.reservation-card-status')).toHaveText('En curso');
    await expect(sent.getByRole('button', { name: 'Abrir incidencia' })).toBeVisible();
    await brunoContext.close();
  });

  // Criterio 2
  test('valida tipo y descripción, permite cancelar y valida la API', async ({ page, request }) => {
    await login(page, ANA);
    const anaToken = await apiToken(request, ANA);
    const reservation = await carpa(request, anaToken, 'received');
    const received = await openCard(page, 'Recibidas', CARPA);
    await received.getByRole('button', { name: 'Abrir incidencia' }).click();

    let form = received.locator('form.incident-form');
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: 'Abrir incidencia' }).click();
    await expect(form.getByRole('alert')).toHaveText([
      'Elige el tipo de incidencia.',
      'El campo "descripción" no es correcto, revísalo.',
    ]);
    await expect(form.getByLabel('Descripción')).toHaveAttribute('aria-invalid', 'true');
    await expect(form.getByRole('radio', { name: 'Daño' })).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await form.getByRole('radio', { name: 'Retraso en la devolución' }).check();
    await expect(form.getByText('Elige el tipo de incidencia.')).toHaveCount(0);
    await form.getByLabel('Descripción').fill('   ');
    await form.getByRole('button', { name: 'Abrir incidencia' }).click();
    await expect(form.getByText('El campo "descripción" no es correcto, revísalo.')).toBeVisible();
    await expect(form.getByLabel('Descripción')).toHaveAttribute('aria-invalid', 'true');
    await expect(form.getByLabel('Descripción')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await form.getByRole('button', { name: 'Cancelar' }).click();
    await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toBeVisible();
    await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toBeFocused();

    const missingType = await request.post(`${API_URL}/reservas/${reservation.id}/incidencia`, {
      headers: auth(anaToken),
      data: { description: 'Descripción válida' },
    });
    expect(missingType.status()).toBe(400);
    expect(await missingType.json()).toEqual({
      error: 'Elige el tipo de incidencia.',
      field: 'type',
    });

    const missingDescription = await request.post(`${API_URL}/reservas/${reservation.id}/incidencia`, {
      headers: auth(anaToken),
      data: { type: 'damage', description: '   ' },
    });
    expect(missingDescription.status()).toBe(400);
    expect(await missingDescription.json()).toEqual({
      error: 'El campo "descripción" no es correcto, revísalo.',
      field: 'description',
    });

    expect((await carpa(request, anaToken, 'received')).incident).toBeNull();
  });

  // Permisos
  // Desde US-09.04 (#642) el arrendatario también abre incidencias, pero solo con sus tipos: con uno
  // del propietario recibe 400. El 403 queda para quien no es de la reserva. Bruno nunca abre una de
  // verdad: la carpa es de este spec.
  test('bruno no puede usar los tipos del propietario, quien no es de la reserva no puede abrirla y una reserva pagada fuera de plazo no permite el botón', async ({
    page,
    request,
  }) => {
    const anaToken = await apiToken(request, ANA);
    const brunoToken = await apiToken(request, BRUNO);
    const carpaReservation = await carpa(request, anaToken, 'received');

    const ownerType = await request.post(`${API_URL}/reservas/${carpaReservation.id}/incidencia`, {
      headers: auth(brunoToken),
      data: { type: 'damage', description: 'Descripción' },
    });
    expect(ownerType.status()).toBe(400);
    expect(await ownerType.json()).toEqual({ error: 'Elige el tipo de incidencia.', field: 'type' });
    const forbidden = await request.post(`${API_URL}/reservas/${carpaReservation.id}/incidencia`, {
      headers: auth(await apiToken(request, ADMIN)),
      data: { type: 'damage', description: 'Descripción' },
    });
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: 'Solo el propietario o el arrendatario pueden abrir una incidencia de este alquiler.',
    });
    expect((await carpa(request, anaToken, 'received')).incident).toBeNull();

    const paid = await createPaidOutOfTimeReservation(request);
    const outOfTime = await request.post(`${API_URL}/reservas/${paid.id}/incidencia`, {
      headers: auth(anaToken),
      data: {},
    });
    expect(outOfTime.status()).toBe(409);
    expect(await outOfTime.json()).toEqual({
      error: 'Solo se puede abrir una incidencia con el alquiler en curso o en las 48 h siguientes a la devolución.',
    });
    const paidNow = (await reservations(request, anaToken)).received.find((r) => r.id === paid.id);
    expect(paidNow).toMatchObject({ canOpenIncident: false, incident: null });

    await login(page, ANA);
    await page.goto('/mis-solicitudes');
    const paidCard = card(page, 'Recibidas', CORTECESPED).filter({
      has: page.locator(`a[href="/entregas/${paid.id}"]`),
    });
    await paidCard.locator('.reservation-card-toggle').click();
    await expect(paidCard.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);
  });

  // Error
  test('un error 500 deja el diálogo activo y permite volver sin abrir la incidencia', async ({
    page,
    request,
  }) => {
    await login(page, ANA);
    const anaToken = await apiToken(request, ANA);
    const reservation = await carpa(request, anaToken, 'received');
    await page.route(`**/api/reservas/${reservation.id}/incidencia`, async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ error: 'Error interno' }),
      });
    });

    const received = await openCard(page, 'Recibidas', CARPA);
    await received.getByRole('button', { name: 'Abrir incidencia' }).click();
    const form = received.locator('form.incident-form');
    await form.getByRole('radio', { name: 'Daño' }).check();
    await form.getByLabel('Descripción').fill('Daño probado por el test de error');
    await form.getByRole('button', { name: 'Abrir incidencia' }).click();

    const dialog = page.getByRole('dialog', { name: '¿Abrir una incidencia?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Abrir incidencia' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'No se ha podido abrir la incidencia. Inténtalo de nuevo.',
    );
    await expect(dialog.getByRole('button', { name: 'Abrir incidencia' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Volver' }).click();
    await expect(dialog).toHaveCount(0);
    expect((await carpa(request, anaToken, 'received')).incident).toBeNull();
  });

  // Criterios 3, 4 y 6. Cambia la BD: en local, `npm run db:seed` antes de repetirlo.
  test.describe('cambia la BD', () => {
    test.describe.configure({ retries: 0 });
    test('abre la incidencia, retiene la fianza y avisa a bruno', async ({ browser, page, request }) => {
      const anaToken = await apiToken(request, ANA);
      const brunoToken = await apiToken(request, BRUNO);
      const before = await myNotifications(request, brunoToken);
      const reservation = await carpa(request, anaToken, 'received');
      const description = `Daño confirmado por el test ${Date.now()}`;

      await login(page, ANA);
      const received = await openCard(page, 'Recibidas', CARPA);
      const form = received.locator('form.incident-form');
      await clickUntilVisible(received.getByRole('button', { name: 'Abrir incidencia' }), form);
      await form.getByRole('radio', { name: 'Daño' }).check();
      await form.getByLabel('Descripción').fill(description);
      await clickUntilVisible(
        form.getByRole('button', { name: 'Abrir incidencia' }),
        page.getByRole('dialog', { name: '¿Abrir una incidencia?' }),
      );

      const dialog = page.getByRole('dialog', { name: '¿Abrir una incidencia?' });
      await expect(dialog.getByText(CARPA)).toBeVisible();
      await expect(dialog.getByText(/solicitada por bruno/)).toBeVisible();
      await expect(dialog.getByText('Tipo: Daño')).toBeVisible();
      await expect(dialog.getByText(`«${description}»`)).toBeVisible();
      await expect(
        dialog.getByText(
          'La plataforma mediará y la fianza de bruno seguirá retenida hasta que el admin resuelva la incidencia.',
        ),
      ).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Volver' })).toBeVisible();
      await dialog.getByRole('button', { name: 'Abrir incidencia' }).click();

      await expect(dialog).toHaveCount(0);
      await expect(received.getByRole('status')).toContainText('Incidencia abierta · Daño');
      // La tarjeta lleva la etiqueta «Incidencia abierta» (mejora #713)
      await expect(received.getByText('Incidencia abierta', { exact: true })).toBeVisible();
      await expect(received.getByRole('status')).toContainText('Fianza: Retenida');
      await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);

      const reopened = await openCard(page, 'Recibidas', CARPA);
      await expect(reopened.getByRole('status')).toContainText('Incidencia abierta · Daño');
      await expect(reopened.getByRole('status')).toContainText('Fianza: Retenida');

      const afterAna = await carpa(request, anaToken, 'received');
      expect(afterAna.incident).toMatchObject({ type: 'damage' });
      expect(afterAna.canOpenIncident).toBe(false);
      expect(['held', 'collected']).toContain(afterAna.depositStatus);

      const duplicate = await request.post(`${API_URL}/reservas/${reservation.id}/incidencia`, {
        headers: auth(anaToken),
        data: { type: 'damage', description },
      });
      expect(duplicate.status()).toBe(409);
      expect(await duplicate.json()).toEqual({ error: 'Este alquiler ya tiene una incidencia.' });

      const afterBruno = await myNotifications(request, brunoToken);
      expect(afterBruno.unreadCount).toBe(before.unreadCount + 1);
      expect(afterBruno.notifications[0]).toMatchObject({
        type: 'incident_opened',
        message: `ana ha abierto una incidencia en el alquiler de ${CARPA}`,
        reservationId: reservation.id,
        read: false,
      });

      const brunoContext = await browser.newContext();
      const brunoPage = await brunoContext.newPage();
      await login(brunoPage, BRUNO);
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
      await expect(first).toContainText(`ana ha abierto una incidencia en el alquiler de ${CARPA}`);
      await first.getByRole('link').click();
      await expect(brunoPage).toHaveURL(
        new RegExp(`/mis-solicitudes\\?pestana=enviadas&solicitud=${reservation.id}$`),
      );
      await brunoContext.close();
    });
  });
});
