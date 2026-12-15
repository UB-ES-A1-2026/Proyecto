// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
/**
 * US-04.06 Pedir más días de un alquiler en curso (issue #65) · tests e2e de la tarea #780
 *
 * Datos (seed, #778): bruno tiene en curso el patinete de ana (10 €/día), desde ayer hasta
 * mañana, y vecino3 tiene pagado el mismo patinete los días +4 y +5 (contando desde hoy). Ningún
 * otro e2e usa ese alquiler. El alquiler del seed no tiene referencia de pasarela, así que la
 * ampliación se guarda sin bloqueo de tarjeta: el fallo del pago (402) se simula en la interfaz.
 *
 * Los tests van en orden y el último cambia la BD: deja una ampliación pendiente. En local,
 * `npm run db:seed` antes de repetir el spec. Aceptar o rechazar la ampliación es US-04.10 (#590)
 * y no se prueba aquí.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const PATINETE = 'Patinete eléctrico plegable';
const NOT_LATER = 'La nueva fecha de fin tiene que ser posterior a la actual.';
const NOT_AVAILABLE = 'El objeto no está disponible en esas fechas.';
const CHOOSE_DATE = 'Elige la nueva fecha de fin.';
const NOT_IN_PROGRESS = 'Solo se pueden pedir más días de un alquiler en curso.';
const ALREADY_PENDING = 'Ya has pedido más días para este alquiler.';
const NOT_RENTER = 'Solo quien tiene alquilado el objeto puede pedir más días.';
const PAYMENT_ERROR = 'No se ha podido bloquear el importe. Inténtalo de nuevo.';
type Credentials = typeof ANA;
type Extension = {
  previousEndDate: string;
  newEndDate: string;
  extraDays: number;
  amount: string;
  status: string;
};
type Reservation = {
  id: string;
  status: string;
  startDate: string;
  endDate: string;
  item: { title: string; dailyPrice?: string };
  extension: Extension | null;
  canRequestExtension: boolean;
};
type Notice = { type: string; message: string; reservationId: string };

const longDate = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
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

async function newUserToken(request: APIRequestContext): Promise<string> {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = { username: `amp_${id}`, email: `amp${id}@rentit.test`, password: PASSWORD };
  const registered = await request.post(`${API_URL}/auth/register`, { data: user });
  expect(registered.status()).toBe(201);
  return apiToken(request, user);
}

async function reservations(
  request: APIRequestContext,
  token: string,
): Promise<{ sent: Reservation[]; received: Reservation[] }> {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()) as { sent: Reservation[]; received: Reservation[] };
}

// El patinete en curso de bruno, visto por él («sent») o por ana («received»).
async function patinete(
  request: APIRequestContext,
  user: Credentials,
  section: 'sent' | 'received',
): Promise<Reservation> {
  const all = await reservations(request, await apiToken(request, user));
  // ana también recibe el pagado de vecino3: se busca el que está en curso
  const reservation = all[section].find(
    (candidate) => candidate.item.title === PATINETE && candidate.status === 'in_progress',
  );
  expect(reservation, `Alquiler de «${PATINETE}»`).toBeTruthy();
  return reservation as Reservation;
}

// Un alquiler de bruno que no está en curso (pagado), para probar que no se puede ampliar.
async function paidRental(request: APIRequestContext): Promise<Reservation> {
  const all = await reservations(request, await apiToken(request, BRUNO));
  const reservation = all.sent.find((candidate) => candidate.status === 'paid');
  expect(reservation, 'Un alquiler pagado de bruno en el seed').toBeTruthy();
  return reservation as Reservation;
}

function card(page: Page, title: string): Locator {
  return page
    .getByRole('region', { name: 'Enviadas' })
    .locator('.reservation-card')
    .filter({ has: page.locator('.reservation-card-title', { hasText: title }) });
}

async function openCard(page: Page, title: string): Promise<Locator> {
  await page.goto('/mis-solicitudes');
  const reservation = card(page, title);
  await reservation.locator('.reservation-card-toggle').click();
  return reservation;
}

async function openDialog(page: Page): Promise<Locator> {
  const reservation = await openCard(page, PATINETE);
  await reservation.getByRole('button', { name: `Pedir más días de ${PATINETE}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Pedir más días' });
  await expect(dialog).toBeVisible();
  return dialog;
}

// El botón de un día del calendario; pasa de mes si hace falta.
async function dayButton(dialog: Locator, date: string): Promise<Locator> {
  const day = dialog.locator(`[data-date="${date}"]`);
  for (let month = 0; month < 3 && (await day.count()) === 0; month += 1) {
    await dialog.getByRole('button', { name: 'Mes siguiente' }).click();
  }
  await expect(day).toBeVisible();
  return day;
}

async function pickDay(dialog: Locator, date: string) {
  await (await dayButton(dialog, date)).click();
}

function postExtension(
  request: APIRequestContext,
  id: string,
  token: string | null,
  endDate: string | undefined,
) {
  return request.post(`${API_URL}/reservas/${id}/ampliacion`, {
    headers: token ? auth(token) : {},
    data: endDate === undefined ? {} : { endDate },
  });
}

// Los tests van en orden y CP-AMP-07 deja una ampliación pendiente en el alquiler del seed. Sin
// reintentos: un reintento volvería a pedirla y daría 409. El CI siembra la BD en cada ejecución,
// así que si falla por otra causa basta con relanzar el job.
test.describe.configure({ mode: 'serial', retries: 0 });

test.describe('US-04.06 Pedir más días de un alquiler en curso', () => {
  // Criterio 1: el botón solo sale en el alquiler en curso del arrendatario
  test('[CP-AMP-01] «Pedir más días» sale en el alquiler en curso y no en uno pagado', async ({
    browser,
    request,
  }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    expect(rental.status).toBe('in_progress');
    expect(rental.canRequestExtension).toBe(true);
    expect(rental.extension).toBeNull();
    expect(rental.item.dailyPrice).toBe('10.00');
    // Solo se puede ampliar lo que está en curso (bruno tiene otros alquileres en curso en el seed)
    const sent = (await reservations(request, await apiToken(request, BRUNO))).sent;
    expect(sent.some((candidate) => candidate.status === 'paid')).toBe(true);
    // Los alquileres con una ampliación sembrada (US-04.10, #781) se salen: ya tienen una pendiente o su
    // fecha de fin ya pasó, y no los toca esta historia.
    for (const candidate of sent.filter(({ extension }) => extension === null)) {
      expect(candidate.canRequestExtension, `${candidate.item.title} (${candidate.status})`).toBe(
        candidate.status === 'in_progress',
      );
    }

    const brunoContext = await browser.newContext();
    const brunoPage = await brunoContext.newPage();
    await login(brunoPage, BRUNO);
    const current = await openCard(brunoPage, PATINETE);
    await expect(current.locator('.reservation-card-status')).toHaveText('En curso');
    await expect(
      current.getByRole('button', { name: `Pedir más días de ${PATINETE}` }),
    ).toBeVisible();
    // Un alquiler pagado, abierto, no lleva el botón
    const paidCard = brunoPage
      .getByRole('region', { name: 'Enviadas' })
      .locator('.reservation-card')
      .filter({ has: brunoPage.locator('.reservation-card-status', { hasText: 'Pagada' }) })
      .first();
    await paidCard.locator('.reservation-card-toggle').click();
    await expect(paidCard.locator('.reservation-card-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(paidCard.getByRole('button', { name: /Pedir más días/ })).toHaveCount(0);
    await brunoContext.close();

    // La propietaria ve el mismo alquiler en «Recibidas» y no puede pedirlo.
    const anaContext = await browser.newContext();
    const anaPage = await anaContext.newPage();
    await login(anaPage, ANA);
    await anaPage.goto('/mis-solicitudes');
    await expect(anaPage.getByRole('region', { name: 'Recibidas' })).toBeVisible();
    await expect(anaPage.getByRole('button', { name: /Pedir más días/ })).toHaveCount(0);
    expect((await patinete(request, ANA, 'received')).canRequestExtension).toBe(false);
    await anaContext.close();
  });

  // Criterio 2: días de más e importe
  test('[CP-AMP-02] la ventana enseña los días de más y el importe', async ({ page, request }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    await login(page, BRUNO);
    const dialog = await openDialog(page);
    await expect(dialog.getByText(`Ahora lo tienes hasta el`, { exact: false })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Confirmar y pagar' })).toBeDisabled();

    await pickDay(dialog, addDays(rental.endDate, 2));
    await expect(dialog.locator('.extension-amount')).toHaveText(
      /2 días más × 10,00\s€ = 20,00\s€/,
    );
    await expect(dialog.getByRole('button', { name: 'Confirmar y pagar' })).toBeEnabled();

    await pickDay(dialog, addDays(rental.endDate, 1));
    await expect(dialog.locator('.extension-amount')).toHaveText(/1 día más × 10,00\s€ = 10,00\s€/);
    await expect(dialog.getByRole('button', { name: 'Confirmar y pagar' })).toBeEnabled();

    // Cancelar no pide nada
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    expect((await patinete(request, BRUNO, 'sent')).extension).toBeNull();
  });

  // Criterio 3: la nueva fecha tiene que ser posterior
  test('[CP-AMP-03] una fecha que no es posterior da error en la ventana y 400 en la API', async ({
    page,
    request,
  }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    await login(page, BRUNO);
    const dialog = await openDialog(page);

    // La fecha de fin actual y un día de dentro del alquiler (hoy)
    const insideDay = addDays(rental.endDate, -1);
    for (const date of [rental.endDate, insideDay]) {
      await pickDay(dialog, date);
      await expect(dialog.getByRole('alert')).toHaveText(NOT_LATER);
      await expect(dialog.getByRole('button', { name: 'Confirmar y pagar' })).toBeDisabled();
      await expect(dialog.locator('.extension-amount')).toHaveCount(0);
    }
    await pickDay(dialog, addDays(rental.endDate, 1));
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Confirmar y pagar' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    const token = await apiToken(request, BRUNO);
    for (const [endDate, message] of [
      [rental.endDate, NOT_LATER],
      [rental.startDate, NOT_LATER],
      [undefined, CHOOSE_DATE],
      ['2026-13-45', CHOOSE_DATE],
    ] as const) {
      const response = await postExtension(request, rental.id, token, endDate);
      expect(response.status(), String(endDate)).toBe(400);
      expect(await response.json()).toEqual({ error: message, field: 'endDate' });
    }
    expect((await patinete(request, BRUNO, 'sent')).extension).toBeNull();
  });

  // Criterio 4: fechas ya reservadas por otra persona
  test('[CP-AMP-04] fechas reservadas por otro: error en la ventana y 409 en la API', async ({
    page,
    request,
  }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    // vecino3 tiene pagados el día de fin + 3 y + 4
    const firstBooked = addDays(rental.endDate, 3);
    const beyondBooked = addDays(rental.endDate, 5);
    await login(page, BRUNO);
    const dialog = await openDialog(page);

    // El primer día reservado no se puede elegir
    await expect(await dayButton(dialog, firstBooked)).toBeDisabled();
    // Un día libre pero después de los reservados: hay que pasar por ellos
    await pickDay(dialog, beyondBooked);
    await expect(dialog.getByRole('alert')).toHaveText(NOT_AVAILABLE);
    await expect(dialog.getByRole('button', { name: 'Confirmar y pagar' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    const token = await apiToken(request, BRUNO);
    for (const endDate of [firstBooked, beyondBooked]) {
      const response = await postExtension(request, rental.id, token, endDate);
      expect(response.status(), endDate).toBe(409);
      expect(await response.json()).toEqual({ error: NOT_AVAILABLE, field: 'endDate' });
    }
    expect((await patinete(request, BRUNO, 'sent')).extension).toBeNull();
  });

  // Error del pago, simulado: el seed no tiene pasarela, así que no puede fallar de verdad
  test('[CP-AMP-05] si el bloqueo falla (402), la ventana sigue abierta y se puede reintentar', async ({
    page,
    request,
  }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    await login(page, BRUNO);
    const dialog = await openDialog(page);
    await page.route(`**/api/reservas/${rental.id}/ampliacion`, async (route) => {
      await route.fulfill({
        status: 402,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ error: PAYMENT_ERROR }),
      });
    });

    await pickDay(dialog, addDays(rental.endDate, 1));
    await dialog.getByRole('button', { name: 'Confirmar y pagar' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(PAYMENT_ERROR);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Confirmar y pagar' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    // Nada ha cambiado: sigue sin ampliación y con el botón
    const after = await patinete(request, BRUNO, 'sent');
    expect(after.extension).toBeNull();
    expect(after.canRequestExtension).toBe(true);
  });

  // Permisos y estado: antes de pedirla de verdad, para no depender de la pendiente
  test('[CP-AMP-06] sin sesión 401; propietaria y otro usuario 403; no en curso o inexistente, 409 y 404', async ({
    request,
  }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    const endDate = addDays(rental.endDate, 1);

    expect((await postExtension(request, rental.id, null, endDate)).status()).toBe(401);

    for (const token of [await apiToken(request, ANA), await newUserToken(request)]) {
      const response = await postExtension(request, rental.id, token, endDate);
      expect(response.status()).toBe(403);
      expect(await response.json()).toEqual({ error: NOT_RENTER });
    }

    // Un alquiler pagado (aún no en curso) de bruno
    const paid = await paidRental(request);
    const notInProgress = await postExtension(
      request,
      paid.id,
      await apiToken(request, BRUNO),
      addDays(paid.endDate, 1),
    );
    expect(notInProgress.status()).toBe(409);
    expect(await notInProgress.json()).toEqual({ error: NOT_IN_PROGRESS });

    const unknown = await postExtension(
      request,
      '00000000-0000-4000-8000-000000000000',
      await apiToken(request, BRUNO),
      endDate,
    );
    expect(unknown.status()).toBe(404);

    // Ninguna de las peticiones ha dejado nada
    expect((await patinete(request, BRUNO, 'sent')).extension).toBeNull();
  });

  // Criterio 5 y estado pendiente. Cambia la BD.
  test('[CP-AMP-07] confirmar deja la ampliación pendiente, sin botón, con el importe de la API y aviso a ana', async ({
    page,
    request,
  }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    const newEnd = addDays(rental.endDate, 2);
    const anaToken = await apiToken(request, ANA);
    const before = (
      (await (
        await request.get(`${API_URL}/notificaciones`, { headers: auth(anaToken) })
      ).json()) as { notifications: Notice[] }
    ).notifications.filter((notice) => notice.type === 'extension_requested').length;

    await login(page, BRUNO);
    const dialog = await openDialog(page);
    await pickDay(dialog, newEnd);
    const shownAmount = await dialog.locator('.extension-amount strong').innerText();
    await dialog.getByRole('button', { name: 'Confirmar y pagar' }).click();
    await expect(dialog).toBeHidden();

    // La tarjeta: pendiente, con lo bloqueado, y sin botón
    const sent = card(page, PATINETE);
    const note = sent.getByRole('status').filter({ hasText: 'Ampliación pendiente hasta el' });
    await expect(note).toContainText(
      `hasta el ${longDate.format(new Date(`${newEnd}T00:00:00Z`))}`,
    );
    await expect(note).toContainText(`Hemos bloqueado ${shownAmount}`);
    await expect(sent.getByRole('button', { name: /Pedir más días/ })).toHaveCount(0);
    await expect(sent.locator('.reservation-card-status')).toHaveText('En curso');

    // La API dice lo mismo que la pantalla; la fecha de fin no cambia hasta que ana responda
    const after = await patinete(request, BRUNO, 'sent');
    expect(after.endDate).toBe(rental.endDate);
    expect(after.canRequestExtension).toBe(false);
    expect(after.extension).toMatchObject({
      status: 'pending',
      previousEndDate: rental.endDate,
      newEndDate: newEnd,
      extraDays: 2,
      amount: '20.00',
    });
    expect(shownAmount).toMatch(/^20,00\s€$/);

    // También tras recargar
    await page.reload();
    await card(page, PATINETE).locator('.reservation-card-toggle').click();
    await expect(
      card(page, PATINETE).getByText('Ampliación pendiente hasta el', { exact: false }).first(),
    ).toBeVisible();

    // ana recibe el aviso
    const notices = (
      (await (
        await request.get(`${API_URL}/notificaciones`, { headers: auth(anaToken) })
      ).json()) as { notifications: Notice[] }
    ).notifications.filter((notice) => notice.type === 'extension_requested');
    expect(notices.length).toBe(before + 1);
    expect(notices.some((notice) => notice.reservationId === rental.id)).toBe(true);
    const received = await patinete(request, ANA, 'received');
    expect(received.extension?.status).toBe('pending');
    expect(received.canRequestExtension).toBe(false);
  });

  // Error: ya hay una pendiente
  test('[CP-AMP-08] con una ampliación pendiente, pedir otra da 409', async ({ request }) => {
    const rental = await patinete(request, BRUNO, 'sent');
    expect(rental.extension?.status).toBe('pending');
    const response = await postExtension(
      request,
      rental.id,
      await apiToken(request, BRUNO),
      addDays(rental.endDate, 1),
    );
    expect(response.status()).toBe(409);
    expect(await response.json()).toEqual({ error: ALREADY_PENDING });
    // La pendiente sigue siendo la primera
    expect((await patinete(request, BRUNO, 'sent')).extension?.amount).toBe('20.00');
  });
});
