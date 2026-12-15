// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * US-05.08 Devolver el objeto en el armario del punto de recogida (issue #592) · tests e2e
 * Un test por criterio de aceptación y por error (casos CP-DEV-01..06 de docs/testing.md) · tarea #683.
 * Desde US-05.09 (tarea #679), el propietario saca la hamaca con el código (CP-DEV-06 ya no la saca).
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado. Del seed se usa la
 * «Hamaca de playa plegable» de bruno, en curso con ana y con entrega en el Mercat de la
 * Barceloneta: es el único alquiler del seed en ese punto, así que sus 4 taquillas están libres, y
 * ningún otro e2e la usa. Los tests van en orden y CP-DEV-05 finaliza el alquiler: para repetirlos
 * hay que volver a ejecutar `db:seed`, que deja la hamaca otra vez en curso.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
type User = typeof ANA;

const ITEM = 'Hamaca de playa plegable';
const POINT = 'Mercat de la Barceloneta';
const NO_LOCKERS = `No quedan taquillas libres en ${POINT}. Inténtalo más tarde.`;
const NOT_RENTER = 'Solo el arrendatario puede devolver el objeto en el armario.';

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

type SentReservation = { id: string; status: string; item: { title: string } };

async function hammock(request: APIRequestContext): Promise<SentReservation | undefined> {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(await apiToken(request, ANA)),
  });
  expect(response.status()).toBe(200);
  const { sent } = (await response.json()) as { sent: SentReservation[] };
  return sent.find((reservation) => reservation.item.title === ITEM);
}

async function brunoNotices(request: APIRequestContext) {
  const response = await request.get(`${API_URL}/notificaciones`, {
    headers: auth(await apiToken(request, BRUNO)),
  });
  expect(response.status()).toBe(200);
  const { notifications } = (await response.json()) as {
    notifications: { reservationId: string; message: string }[];
  };
  return notifications;
}

async function openTracking(page: Page) {
  await page.goto(`/entregas/${reservationId}`);
  await expect(page.getByRole('heading', { level: 1, name: `Entrega de ${ITEM}` })).toBeVisible();
}

function lockerPanel(page: Page) {
  return page.getByRole('region', { name: 'Armario del punto de recogida' });
}

// Bug #738: al dejarlo en el armario el alquiler ya está «Finalizada», así que «Devuelto en el
// armario» queda como paso hecho, no como el actual. Generado con asistencia de IA – revisado por Alex, 14/12/2026
function step(page: Page, text: string) {
  return page.locator('.tracking-steps li', { hasText: text });
}

function successNotice(page: Page) {
  return page.locator('.form-success[role="status"]');
}

// Pide una taquilla y devuelve su número, leído de «Deja … en la taquilla N de …».
async function requestLocker(page: Page): Promise<number> {
  await lockerPanel(page).getByRole('button', { name: 'Devolver en el armario' }).click();
  const assigned = lockerPanel(page).getByRole('status');
  await expect(assigned).toHaveText(
    new RegExp(`^Deja ${ITEM} en la taquilla [1-4] de ${POINT}\\.$`),
  );
  return Number((await assigned.innerText()).match(/taquilla (\d)/)![1]);
}

let reservationId: string;
let lockerNumber: number;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  const reservation = await hammock(request);
  expect(
    reservation?.status,
    `La hamaca de ana tiene que estar «En curso»: ejecuta \`npm run db:seed\` antes de repetir este spec`,
  ).toBe('in_progress');
  reservationId = reservation!.id;
});

test.describe('US-05.08 Devolver el objeto en el armario', () => {
  // Criterio 1 (y «Ver entrega» desde «Mis solicitudes»)
  test('[CP-DEV-01] en una reserva «En curso» en punto de recogida, el arrendatario ve «Devolver en el armario»', async ({
    page,
  }) => {
    await login(page, ANA);
    await page.goto('/mis-solicitudes');
    const card = page
      .getByRole('region', { name: 'Enviadas' })
      .locator('.reservation-card')
      .filter({ hasText: ITEM });
    await card.getByRole('button', { name: new RegExp(ITEM) }).click();
    await card.getByRole('link', { name: 'Ver entrega' }).click();

    await expect(page).toHaveURL(new RegExp(`/entregas/${reservationId}$`));
    await expect(lockerPanel(page)).toContainText(
      'Devuelve el objeto en una taquilla del punto de recogida y bruno lo recogerá cuando quiera.',
    );
    await expect(
      lockerPanel(page).getByRole('button', { name: 'Devolver en el armario' }),
    ).toBeEnabled();
  });

  // Error: solo el arrendatario de esa reserva
  test('[CP-DEV-02] el propietario no ve «Devolver en el armario» y la API se lo impide', async ({
    page,
    request,
  }) => {
    await login(page, BRUNO);
    await openTracking(page);
    await expect(page.getByRole('button', { name: 'Devolver en el armario' })).toHaveCount(0);

    const response = await request.post(`${API_URL}/entregas/${reservationId}/taquilla`, {
      headers: auth(await apiToken(request, BRUNO)),
    });
    expect(response.status()).toBe(403);
    expect((await response.json()).error).toBe(NOT_RENTER);
  });

  // Criterio 2
  test('[CP-DEV-03] la app le asigna una taquilla libre, y puede soltarla si cambia de idea', async ({
    page,
  }) => {
    await login(page, ANA);
    await openTracking(page);

    const number = await requestLocker(page);

    await expect(lockerPanel(page)).toContainText(/Te la guardamos hasta las \d{2}:\d{2}\./);
    await lockerPanel(page).getByRole('button', { name: 'Ya no lo dejaré en el armario' }).click();
    await expect(successNotice(page)).toHaveText(`Hemos liberado la taquilla ${number}.`);
    await expect(
      lockerPanel(page).getByRole('button', { name: 'Devolver en el armario' }),
    ).toBeVisible();
  });

  // Error: sin taquillas libres. El seed solo tiene este alquiler en el punto y no se pueden llenar
  // las 4 taquillas desde aquí: la respuesta de la API se simula (el 409 lo prueba
  // `backend/tests/api/lockerReturn.test.ts`).
  test('[CP-DEV-04] sin taquillas libres sale el aviso y no se asigna ninguna', async ({
    page,
  }) => {
    await login(page, ANA);
    await openTracking(page);
    await page.route(`**/api/entregas/${reservationId}/taquilla`, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 409, json: { error: NO_LOCKERS } })
        : route.fallback(),
    );

    await lockerPanel(page).getByRole('button', { name: 'Devolver en el armario' }).click();

    await expect(lockerPanel(page).getByRole('alert')).toHaveText(NO_LOCKERS);
    await expect(lockerPanel(page).getByText(/^Deja /)).toHaveCount(0);
    await expect(
      lockerPanel(page).getByRole('button', { name: 'Devolver en el armario' }),
    ).toBeVisible();
  });

  // Criterio 3
  test('[CP-DEV-05] al confirmar, la entrega muestra «Devuelto en el armario» y el propietario recibe el aviso', async ({
    page,
    request,
  }) => {
    await login(page, ANA);
    await openTracking(page);
    lockerNumber = await requestLocker(page);

    await lockerPanel(page).getByRole('button', { name: 'Ya lo he dejado' }).click();
    const dialog = page.getByRole('dialog', { name: 'Ya lo he dejado' });
    await expect(dialog).toContainText(
      `¿Has dejado el objeto en la taquilla ${lockerNumber}? No se puede deshacer`,
    );
    await expect(dialog).toContainText(
      `bruno recibirá un aviso para recogerlo en ${POINT}. Al dejarlo, el alquiler pasa a «Finalizada».`,
    );
    await dialog.getByRole('button', { name: 'Sí, ya lo he dejado' }).click();

    await expect(successNotice(page)).toHaveText(
      'Listo. Hemos avisado a bruno para que lo recoja.',
    );
    // Bug #738: dejarlo cuenta como devuelto, aunque bruno aún no lo haya sacado.
    await expect(step(page, 'Devuelto en el armario · esperando a bruno')).toContainText('(hecho)');
    await expect(page.locator('.tracking-steps li').last()).toContainText(/Finalizada \(hecho\)/);
    expect((await hammock(request))?.status).toBe('finished');
    await expect(page.getByText(`Taquilla ${lockerNumber} de ${POINT},`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Devolver en el armario' })).toHaveCount(0);
    const notices = await brunoNotices(request);
    expect(notices).toContainEqual(
      expect.objectContaining({
        reservationId,
        message: `ana ha dejado ${ITEM} en el armario de ${POINT}`,
      }),
    );
  });

  // Al terminar: el propietario ve en qué taquilla está; el alquiler ya acabó (bug #738). Desde
  // US-05.09 (tarea #679) lo saca con el código del armario: ese paso lo prueba CP-QRV-05
  // (recuperar-del-armario.spec.ts), y aquí se comprueba que la API ya no lo saca con «recogida».
  // Tarea #679. Generado con asistencia de IA – revisado por Alex, 14/12/2026
  test('[CP-DEV-06] el propietario ve en qué taquilla está; el alquiler ya está «Finalizada» y se saca con el código', async ({
    page,
    request,
  }) => {
    await login(page, BRUNO);
    await openTracking(page);
    const collect = page.getByRole('region', { name: 'Recoger del armario' });
    await expect(collect).toContainText(`${ITEM} está en la taquilla ${lockerNumber} de ${POINT}.`);
    await expect(step(page, `Devuelto en el armario · taquilla ${lockerNumber}`)).toBeVisible();
    await expect(page.locator('.tracking-steps li').last()).toContainText(/Finalizada \(hecho\)/);
    expect((await hammock(request))?.status).toBe('finished');

    const token = await apiToken(request, BRUNO);
    const withdrawn = await request.post(`${API_URL}/entregas/${reservationId}/taquilla/recogida`, {
      headers: auth(token),
    });
    expect(withdrawn.status()).toBe(409);
    expect(await withdrawn.json()).toEqual({
      error: 'El objeto está en el armario: ábrelo con tu código.',
    });
  });
});
