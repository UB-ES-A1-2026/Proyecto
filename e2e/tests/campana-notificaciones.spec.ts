// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
// Mejora #717: cada aviso empieza por el título de su tipo.
// Generado con asistencia de IA – revisado por Max, 13/12/2026
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * US-06.03 Ver mis notificaciones en la campana (issue #71) · tests e2e de la tarea S3-T26 (#513)
 * Un test por criterio de aceptación; el criterio 5 (qué genera una notificación) tiene un test por
 * evento probado. Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado.
 *
 * Datos: la campana de ana viene del seed (`upsertDemoNotifications`, backend/prisma/demoSeed.ts):
 * avisos leídos y sin leer de las solicitudes de DEMO_RESERVATIONS. Ningún test cambia esos avisos
 * ni el seed: lo demás se crea por la API con arrendatarios nuevos (POST /auth/register), que
 * piden objetos de ana en fechas de dentro de 3 o 4 años. Así cada cuenta nueva parte sin avisos,
 * se puede repetir sin `db:seed` y los textos llevan el nombre único del arrendatario.
 * Los avisos de ana (propietaria) se comprueban de forma relativa: su número sube en uno y el aviso
 * nuevo, con el nombre único, sale el primero de «Nuevas».
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
type Credentials = { email: string; password: string };
type Account = Credentials & { username: string };

// Objeto de ana que se entrega en un punto de recogida (no necesita dirección). Solo lo usan los
// e2e de cancelar y de filtrar, que no cuentan sus solicitudes: así estos tests no cambian lo que
// ven los demás sobre «Carro de la compra plegable», «Taladro percutor Bosch», etc.
const PADDLE = 'Tabla de paddle surf hinchable';
const EMPTY_MESSAGE = 'No tienes notificaciones.';

const usedDates = new Set<string>();

// Una fecha aleatoria, de dentro de 3 a 4 años: no choca con las solicitudes de otros tests
function futureDate(): string {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const date = new Date();
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() + 1100 + Math.floor(Math.random() * 365));
    const iso = date.toISOString().slice(0, 10);
    if (!usedDates.has(iso)) {
      usedDates.add(iso);
      return iso;
    }
  }
  throw new Error('No se pudo generar una fecha única para la solicitud.');
}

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

// Inicia sesión y espera a que el canal en tiempo real (SSE) esté abierto: así los cambios que
// se hagan después por la API llegan sin recargar, sin esperas fijas
async function loginLive(page: Page, user: Credentials) {
  const stream = page.waitForResponse((response) => response.url().endsWith('/eventos/stream'));
  await login(page, user);
  expect((await stream).status()).toBe(200);
}

async function apiToken(request: APIRequestContext, user: Credentials): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

// Cuenta nueva con datos únicos: parte sin ninguna notificación
async function newAccount(request: APIRequestContext): Promise<Account> {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = { username: `campana_${id}`, email: `campana${id}@rentit.test`, password: PASSWORD };
  const response = await request.post(`${API_URL}/auth/register`, { data: user });
  expect(response.status()).toBe(201);
  return user;
}

async function itemId(request: APIRequestContext, title: string): Promise<string> {
  const response = await request.get(`${API_URL}/objetos`, { params: { q: title } });
  const { items } = await response.json();
  const item = items.find((candidate: { title: string }) => candidate.title === title);
  expect(item, `No está «${title}» en el catálogo: falta el seed`).toBeTruthy();
  return item.id;
}

// El arrendatario pide un objeto de ana (con la tarjeta simulada); devuelve el id de la solicitud
async function requestItem(
  request: APIRequestContext,
  renterToken: string,
  title: string,
): Promise<string> {
  return requestItemById(request, renterToken, await itemId(request, title));
}

async function requestItemById(
  request: APIRequestContext,
  renterToken: string,
  id: string,
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const date = futureDate();
    const options = await request.get(`${API_URL}/objetos/${id}/entrega`, {
      headers: auth(renterToken),
      params: { startDate: date },
    });
    expect(options.status()).toBe(200);
    const { pickupPoints } = (await options.json()) as { pickupPoints: { id: string }[] };
    const created = await request.post(`${API_URL}/reservas`, {
      headers: auth(renterToken),
      data: {
        itemId: id,
        startDate: date,
        endDate: date,
        deliveryMode: 'pickup_point',
        pickupPointId: pickupPoints[0].id,
        confirmationTokenId: 'ctoken_simulado',
      },
    });
    if (created.status() === 201) return (await created.json()).id;
    expect([400, 409], `Crear la solicitud: ${await created.text()}`).toContain(created.status());
  }
  throw new Error(`No se pudo pedir el objeto ${id}`);
}

// Un propietario nuevo publica un objeto propio (sin fotos), que solo usa el test y se retira al
// acabar. Precio alto y categoría «Otros» para no cruzarse con los filtros de otros e2e.
async function publishOwnItem(request: APIRequestContext, ownerToken: string, title: string) {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(ownerToken),
    data: {
      title,
      description: 'Objeto de prueba para el e2e de la campana de notificaciones.',
      categoryId: categories.find((category) => category.name === 'Otros')?.id,
      dailyPrice: 95,
      neighborhood: 'Sants',
      homeDelivery: false,
      riderDelivery: false,
      pickupPointDelivery: true,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()).id as string;
}

async function withdrawAsAdmin(request: APIRequestContext, itemId: string) {
  const response = await request.post(`${API_URL}/admin/objetos/${itemId}/retirar`, {
    headers: auth(await apiToken(request, ADMIN)),
    data: { reason: 'other', details: 'Limpieza del e2e de la campana.' },
  });
  expect(response.status(), await response.text()).toBeLessThan(300);
}

async function ownerDecides(
  request: APIRequestContext,
  action: 'aceptar' | 'rechazar',
  reservationId: string,
  ownerToken?: string,
) {
  const response = await request.post(`${API_URL}/reservas/${reservationId}/${action}`, {
    headers: auth(ownerToken ?? (await apiToken(request, ANA))),
  });
  expect(response.status(), `${action}: ${await response.text()}`).toBe(200);
}

type Notice = {
  id: string;
  reservationId: string;
  message: string;
  read: boolean;
  link: string;
  createdAt: string;
};

async function myNotices(request: APIRequestContext, token: string) {
  const response = await request.get(`${API_URL}/notificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()) as { unreadCount: number; notifications: Notice[] };
}

async function markRead(request: APIRequestContext, token: string, id: string) {
  const response = await request.patch(`${API_URL}/notificaciones/${id}/leida`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(204);
}

// Un arrendatario nuevo con cuatro avisos, del más antiguo al más nuevo:
//   1. aceptan · 2. rechazan · 3. rechazan · 4. aceptan (todas de PADDLE, con fechas distintas)
// Los dos primeros ya están leídos: «Nuevas» = [4, 3] y «Leídas» = [2, 1]. Como los textos se
// repiten, cada aviso se reconoce por la solicitud a la que lleva (`solicitud=<id>` en su enlace).
async function renterWithNotices(request: APIRequestContext) {
  const renter = await newAccount(request);
  const token = await apiToken(request, renter);
  const first = await requestItem(request, token, PADDLE);
  await ownerDecides(request, 'aceptar', first);
  const second = await requestItem(request, token, PADDLE);
  await ownerDecides(request, 'rechazar', second);
  const third = await requestItem(request, token, PADDLE);
  await ownerDecides(request, 'rechazar', third);
  const lastAccepted = await requestItem(request, token, PADDLE);
  await ownerDecides(request, 'aceptar', lastAccepted);

  const { notifications } = await myNotices(request, token);
  expect(notifications).toHaveLength(4);
  const messages = notifications.map(({ message }) => message);
  expect(messages).toEqual([
    `Han aceptado tu solicitud de ${PADDLE}`,
    `Han rechazado tu solicitud de ${PADDLE}`,
    `Han rechazado tu solicitud de ${PADDLE}`,
    `Han aceptado tu solicitud de ${PADDLE}`,
  ]);
  expect(notifications.map(({ reservationId }) => reservationId)).toEqual([
    lastAccepted,
    third,
    second,
    first,
  ]);
  await markRead(request, token, notifications[2].id);
  await markRead(request, token, notifications[3].id);
  return { renter, token, reservations: { first, second, third, lastAccepted }, lastAccepted };
}

// El enlace de un aviso de solicitud del arrendatario: «Mis solicitudes» → «Enviadas», con la
// solicitud abierta
function solicitud(reservationId: string): RegExp {
  return new RegExp(`^/mis-solicitudes\\?pestana=enviadas&solicitud=${reservationId}$`);
}

function bell(page: Page): Locator {
  return page.getByRole('button', { name: /^Notificaciones/ });
}

// El número de la campana va en el nombre accesible: «Notificaciones, 3 sin leer»
function unreadName(count: number): string {
  return count === 0 ? 'Notificaciones' : `Notificaciones, ${count} sin leer`;
}

async function openBell(page: Page): Promise<Locator> {
  await bell(page).click();
  const panel = page.getByRole('region', { name: 'Notificaciones' });
  await expect(panel).toBeVisible();
  return panel;
}

function section(panel: Locator, name: 'Nuevas' | 'Leídas'): Locator {
  return panel.getByRole('list', { name, exact: true });
}

test.describe('US-06.03 Ver mis notificaciones en la campana', () => {
  // Las animaciones de entrada de la página no deben mover la lista al pulsar
  test.use({ reducedMotion: 'reduce' });

  // Criterio 1
  test('la cabecera muestra la campana con el número de avisos sin leer', async ({
    page,
    request,
  }) => {
    // Los avisos sin leer del seed de ana
    const { unreadCount } = await myNotices(request, await apiToken(request, ANA));
    expect(unreadCount, 'Faltan los avisos del seed de ana: npm run db:seed').toBeGreaterThan(0);

    await login(page, ANA);

    const header = page.getByRole('banner');
    await expect(header.getByRole('button', { name: unreadName(unreadCount) })).toBeVisible();
    await expect(bell(page).locator('.nav-bell-count')).toHaveText(
      unreadCount > 99 ? '99+' : String(unreadCount),
    );
  });

  // Criterio 1
  test('sin avisos sin leer, la campana no muestra ningún número', async ({ page, request }) => {
    const { renter } = await renterWithNotices(request);
    const token = await apiToken(request, renter);
    // Se leen los dos que quedaban y el número desaparece
    for (const { id, read } of (await myNotices(request, token)).notifications) {
      if (!read) await markRead(request, token, id);
    }
    expect((await myNotices(request, token)).unreadCount).toBe(0);

    await login(page, renter);
    // Con los avisos cargados (están todos en «Leídas»), la campana sigue sin número
    const panel = await openBell(page);
    await expect(section(panel, 'Leídas').getByRole('listitem')).toHaveCount(4);
    await expect(panel.getByRole('heading', { name: 'Nuevas' })).toHaveCount(0);
    await expect(bell(page)).toHaveAccessibleName('Notificaciones');
    await expect(bell(page).locator('.nav-bell-count')).toHaveCount(0);
  });

  // Criterio 2
  test('al pulsarla, la lista tiene «Nuevas» (resaltadas) y «Leídas», cada una de la más reciente a la más antigua', async ({
    page,
    request,
  }) => {
    const { renter, reservations } = await renterWithNotices(request);

    await login(page, renter);
    await expect(bell(page)).toHaveAccessibleName(unreadName(2));
    const panel = await openBell(page);

    // Las dos secciones, en este orden
    await expect(panel.getByRole('heading', { level: 3 })).toHaveText(['Nuevas', 'Leídas']);

    const nuevas = section(panel, 'Nuevas').getByRole('listitem');
    await expect(nuevas).toHaveCount(2);
    await expect(nuevas.nth(0)).toContainText(`Han aceptado tu solicitud de ${PADDLE}`);
    await expect(nuevas.nth(0).getByRole('link')).toHaveAttribute(
      'href',
      solicitud(reservations.lastAccepted),
    );
    await expect(nuevas.nth(1)).toContainText(`Han rechazado tu solicitud de ${PADDLE}`);
    await expect(nuevas.nth(1).getByRole('link')).toHaveAttribute(
      'href',
      solicitud(reservations.third),
    );

    const leidas = section(panel, 'Leídas').getByRole('listitem');
    await expect(leidas).toHaveCount(2);
    await expect(leidas.nth(0)).toContainText(`Han rechazado tu solicitud de ${PADDLE}`);
    await expect(leidas.nth(0).getByRole('link')).toHaveAttribute(
      'href',
      solicitud(reservations.second),
    );
    await expect(leidas.nth(1)).toContainText(`Han aceptado tu solicitud de ${PADDLE}`);
    await expect(leidas.nth(1).getByRole('link')).toHaveAttribute(
      'href',
      solicitud(reservations.first),
    );

    // Solo las nuevas van resaltadas
    await expect(section(panel, 'Nuevas').locator('.notification.is-unread')).toHaveCount(2);
    await expect(section(panel, 'Leídas').locator('.notification.is-unread')).toHaveCount(0);
  });

  // Criterio 3
  test('al pulsar una notificación se marca como leída, baja el número y se va a la pantalla relacionada', async ({
    page,
    request,
  }) => {
    const { renter, token, lastAccepted } = await renterWithNotices(request);

    await login(page, renter);
    await expect(bell(page)).toHaveAccessibleName(unreadName(2));
    const panel = await openBell(page);
    await panel
      .getByRole('link', { name: /^Solicitud aceptada Han aceptado tu solicitud de/ })
      .first()
      .click();

    // «Han aceptado tu solicitud…» lleva a «Mis solicitudes» → «Enviadas», con la solicitud abierta
    await expect(page).toHaveURL(
      new RegExp(`/mis-solicitudes\\?pestana=enviadas&solicitud=${lastAccepted}$`),
    );
    await expect(page.getByRole('heading', { level: 1, name: 'Mis solicitudes' })).toBeVisible();
    // El número baja de 2 a 1 y la API la tiene como leída
    await expect(bell(page)).toHaveAccessibleName(unreadName(1));
    await expect.poll(async () => (await myNotices(request, token)).unreadCount).toBe(1);

    // Y ahora está en «Leídas», la primera (la más reciente de las leídas)
    const reopened = await openBell(page);
    await expect(section(reopened, 'Nuevas').getByRole('listitem')).toHaveCount(1);
    await expect(
      section(reopened, 'Leídas').getByRole('listitem').first().getByRole('link'),
    ).toHaveAttribute('href', solicitud(lastAccepted));
  });

  // Criterio 4
  test('sin notificaciones se muestra «No tienes notificaciones.»', async ({ page, request }) => {
    const renter = await newAccount(request);

    await login(page, renter);
    const panel = await openBell(page);

    await expect(panel.getByText(EMPTY_MESSAGE)).toBeVisible();
    await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(0);
    await expect(bell(page).locator('.nav-bell-count')).toHaveCount(0);
  });

  // Criterio 5
  test('al propietario le llega el aviso de una solicitud nueva, y a «Recibidas»', async ({
    page,
    request,
  }) => {
    const renter = await newAccount(request);
    await loginLive(page, ANA);
    const before = (await myNotices(request, await apiToken(request, ANA))).unreadCount;
    await expect(bell(page)).toHaveAccessibleName(unreadName(before));

    const reservationId = await requestItem(request, await apiToken(request, renter), PADDLE);

    // Llega sin recargar (canal en tiempo real)
    await expect(bell(page)).toHaveAccessibleName(unreadName(before + 1), { timeout: 15_000 });
    const panel = await openBell(page);
    const first = section(panel, 'Nuevas').getByRole('listitem').first();
    await expect(first).toContainText(
      `${renter.username} te ha enviado una solicitud de ${PADDLE}`,
    );
    await first.getByRole('link').click();
    await expect(page).toHaveURL(
      new RegExp(`/mis-solicitudes\\?pestana=recibidas&solicitud=${reservationId}$`),
    );
    await expect(bell(page)).toHaveAccessibleName(unreadName(before));
  });

  // Criterio 5
  test('al arrendatario le llega «Han aceptado tu solicitud de …» cuando el propietario la acepta', async ({
    page,
    request,
  }) => {
    const renter = await newAccount(request);
    const reservationId = await requestItem(request, await apiToken(request, renter), PADDLE);
    await loginLive(page, renter);
    await expect(bell(page)).toHaveAccessibleName('Notificaciones');

    await ownerDecides(request, 'aceptar', reservationId);

    await expect(bell(page)).toHaveAccessibleName(unreadName(1), { timeout: 15_000 });
    const panel = await openBell(page);
    await expect(section(panel, 'Nuevas').getByRole('listitem')).toHaveText(
      new RegExp(`^Solicitud aceptada Han aceptado tu solicitud de ${PADDLE}`),
    );
  });

  // Criterio 5
  test('al arrendatario le llega «Han rechazado tu solicitud de …» cuando el propietario la rechaza', async ({
    page,
    request,
  }) => {
    const renter = await newAccount(request);
    const reservationId = await requestItem(request, await apiToken(request, renter), PADDLE);

    await ownerDecides(request, 'rechazar', reservationId);

    await login(page, renter);
    await expect(bell(page)).toHaveAccessibleName(unreadName(1));
    const panel = await openBell(page);
    await expect(section(panel, 'Nuevas').getByRole('listitem')).toHaveText(
      new RegExp(`^Solicitud rechazada Han rechazado tu solicitud de ${PADDLE}`),
    );
  });

  // Criterio 5
  test('al propietario le llega «… ha cancelado la solicitud de …» cuando el arrendatario cancela', async ({
    page,
    request,
  }) => {
    const renter = await newAccount(request);
    const renterToken = await apiToken(request, renter);
    const reservationId = await requestItem(request, renterToken, PADDLE);
    await loginLive(page, ANA);
    const before = (await myNotices(request, await apiToken(request, ANA))).unreadCount;
    await expect(bell(page)).toHaveAccessibleName(unreadName(before));

    const cancelled = await request.post(`${API_URL}/reservas/${reservationId}/cancelar`, {
      headers: auth(renterToken),
    });
    expect(cancelled.status()).toBe(200);

    // Ana ya tenía el aviso de la solicitud; ahora llega el de la cancelación
    await expect(bell(page)).toHaveAccessibleName(unreadName(before + 1), { timeout: 15_000 });
    const panel = await openBell(page);
    await expect(section(panel, 'Nuevas').getByRole('listitem').first()).toContainText(
      `${renter.username} ha cancelado la solicitud de ${PADDLE}`,
    );
  });

  // Criterio 5
  test('al arrendatario le llega «… ha cancelado la solicitud de …» cuando el propietario cancela', async ({
    page,
    request,
  }) => {
    const owner = await newAccount(request);
    const ownerToken = await apiToken(request, owner);
    const renter = await newAccount(request);
    const renterToken = await apiToken(request, renter);
    const title = `Mesa plegable e2e ${owner.username}`;
    const itemId = await publishOwnItem(request, ownerToken, title);
    try {
      // El propietario solo puede cancelar una solicitud ya aceptada (si está pendiente, la rechaza)
      const reservationId = await requestItemById(request, renterToken, itemId);
      await ownerDecides(request, 'aceptar', reservationId, ownerToken);
      await loginLive(page, renter);
      // Ya tiene el aviso de la aceptación; el de la cancelación es el siguiente
      await expect(bell(page)).toHaveAccessibleName(unreadName(1));

      const cancelled = await request.post(`${API_URL}/reservas/${reservationId}/cancelar`, {
        headers: auth(ownerToken),
      });
      expect(cancelled.status(), await cancelled.text()).toBe(200);

      await expect(bell(page)).toHaveAccessibleName(unreadName(2), { timeout: 15_000 });
      const panel = await openBell(page);
      await expect(section(panel, 'Nuevas').getByRole('listitem').first()).toHaveText(
        new RegExp(`^Solicitud cancelada ${owner.username} ha cancelado la solicitud de ${title}`),
      );
      await panel.getByRole('link', { name: /ha cancelado la solicitud/ }).click();
      await expect(page).toHaveURL(
        new RegExp(`/mis-solicitudes\\?pestana=enviadas&solicitud=${reservationId}$`),
      );
    } finally {
      await withdrawAsAdmin(request, itemId);
    }
  });

  // Criterio 5
  test('al arrendatario le llega «Se ha retirado … y tu solicitud se ha cancelado.» cuando el admin retira el objeto', async ({
    page,
    request,
  }) => {
    const owner = await newAccount(request);
    const ownerToken = await apiToken(request, owner);
    const renter = await newAccount(request);
    const renterToken = await apiToken(request, renter);
    const title = `Mesa plegable e2e ${renter.username}`;
    const itemId = await publishOwnItem(request, ownerToken, title);
    // La solicitud sigue pendiente (activa) cuando el admin retira el objeto
    await requestItemById(request, renterToken, itemId);
    await loginLive(page, renter);
    await expect(bell(page)).toHaveAccessibleName('Notificaciones');

    await withdrawAsAdmin(request, itemId);

    await expect(bell(page)).toHaveAccessibleName(unreadName(1), { timeout: 15_000 });
    const panel = await openBell(page);
    await expect(section(panel, 'Nuevas').getByRole('listitem')).toHaveText(
      new RegExp(`^Solicitud cancelada Se ha retirado ${title} y tu solicitud se ha cancelado\\.`),
    );
  });

  // Criterio 5 (resto): los avisos de los cambios de la entrega (US-05.02) y de las valoraciones
  // (US-08.01 y US-08.02) no se repiten aquí porque necesitan un alquiler completo con rider. Los
  // cubren los tests de API backend/tests/api/notificationTriggers.test.ts (entrega y valoraciones),
  // backend/tests/api/deliveryTracking.test.ts y backend/tests/api/ratings.test.ts.

  // Errores y casos límite de #71: «Cada usuario solo ve sus notificaciones»
  test('cada usuario solo ve sus notificaciones', async ({ page, request }) => {
    const { renter } = await renterWithNotices(request);
    const other = await newAccount(request);

    // La API de otro no las devuelve ni deja marcarlas
    const otherToken = await apiToken(request, other);
    expect((await myNotices(request, otherToken)).notifications).toEqual([]);
    const [{ id }] = (await myNotices(request, await apiToken(request, renter))).notifications;
    const stranger = await request.patch(`${API_URL}/notificaciones/${id}/leida`, {
      headers: auth(otherToken),
    });
    expect(stranger.status()).toBe(404);

    await login(page, other);
    const panel = await openBell(page);
    await expect(panel.getByText(EMPTY_MESSAGE)).toBeVisible();
    await expect(panel.getByText(PADDLE)).toHaveCount(0);
  });

  test('la campana no se ve en el panel de administración', async ({ page }) => {
    // El admin entra directamente a /admin al iniciar sesión
    await page.goto('/login');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(ADMIN.email);
    await page.getByLabel('Contraseña', { exact: true }).fill(ADMIN.password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(
      page
        .getByRole('navigation', { name: 'Administración' })
        .getByRole('link', { name: 'Resumen' }),
    ).toBeVisible();
    await expect(bell(page)).toHaveCount(0);

    await page.goto('/admin/solicitudes');
    await expect(page).toHaveURL(/\/admin\/solicitudes$/);
    await expect(bell(page)).toHaveCount(0);
  });
});
