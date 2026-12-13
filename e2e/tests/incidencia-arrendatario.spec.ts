// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai
/**
 * US-09.04 Abrir una incidencia como arrendatario (issue #449) · tests e2e de la tarea #684
 *
 * Datos: la cafetera italiana del seed es de ana, la tiene bruno, está «En curso» desde ayer y no
 * tiene incidencia. Es de este spec; la carpa es de abrir-incidencia.spec.ts. El aviso de ana se
 * compara con su estado anterior.
 *
 * El último test cambia la BD: en local, `npm run db:seed` antes de repetir el spec. El resto no la
 * cambia y se puede repetir con `--grep-invert "cambia la BD"`.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const CAFETERA = 'Cafetera italiana para 6 tazas';
const TYPE_ERROR = 'Elige el tipo de incidencia.';
const DESCRIPTION_ERROR = 'El campo "descripción" no es correcto, revísalo.';
const ALREADY_OPEN = 'Este alquiler ya tiene una incidencia.';
const MOBILE = { width: 390, height: 844 };

type Credentials = typeof ANA;
type Section = 'Enviadas' | 'Recibidas';
type Reservation = {
  id: string;
  status: string;
  item: { title: string };
  incident: { type: string } | null;
  canOpenIncident: boolean;
};
type Notice = { type: string; message: string; reservationId: string; read: boolean };

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function login(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  // El admin no tiene «Mi perfil»: basta con salir de /login.
  await expect(page).not.toHaveURL(/\/login$/);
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

async function cafetera(
  request: APIRequestContext,
  token: string,
  section: 'sent' | 'received' = 'sent',
): Promise<Reservation> {
  const all = await reservations(request, token);
  const found = all[section].find((candidate) => candidate.item.title === CAFETERA);
  expect(found, `Alquiler de «${CAFETERA}»`).toBeTruthy();
  return found as Reservation;
}

async function notifications(
  request: APIRequestContext,
  token: string,
): Promise<{ unreadCount: number; notifications: Notice[] }> {
  const response = await request.get(`${API_URL}/notificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()) as { unreadCount: number; notifications: Notice[] };
}

function card(page: Page, section: Section, title: string): Locator {
  return page
    .getByRole('region', { name: section })
    .locator('.reservation-card')
    .filter({ has: page.locator('.reservation-card-title', { hasText: title }) });
}

async function openCard(page: Page, section: Section): Promise<Locator> {
  await page.goto('/mis-solicitudes');
  const reservation = card(page, section, CAFETERA);
  await reservation.locator('.reservation-card-toggle').click();
  return reservation;
}

async function openForm(page: Page): Promise<Locator> {
  const sent = await openCard(page, 'Enviadas');
  await sent.getByRole('button', { name: 'Abrir incidencia' }).click();
  const form = sent.locator('form.incident-form');
  await expect(form).toBeVisible();
  return form;
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('US-09.04 Abrir una incidencia como arrendatario', () => {
  // Criterio 1
  test('bruno llega desde la cabecera y ve «Abrir incidencia» con sus dos tipos', async ({
    page,
    request,
  }) => {
    const reservation = await cafetera(request, await apiToken(request, BRUNO));
    expect(reservation).toMatchObject({
      status: 'in_progress',
      canOpenIncident: true,
      incident: null,
    });

    await login(page, BRUNO);
    await page
      .getByRole('link', { name: /^Mis solicitudes/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/mis-solicitudes/);
    const sent = card(page, 'Enviadas', CAFETERA);
    await sent.locator('.reservation-card-toggle').click();
    await expect(sent.locator('.reservation-card-status')).toHaveText('En curso');
    await sent.getByRole('button', { name: 'Abrir incidencia' }).click();

    const form = sent.locator('form.incident-form');
    await expect(form.getByRole('radio')).toHaveCount(2);
    await expect(form.getByRole('radio', { name: 'Ha llegado dañado' })).not.toBeChecked();
    await expect(form.getByRole('radio', { name: 'No ha llegado' })).not.toBeChecked();
    await expect(form.getByLabel('Descripción')).toHaveValue('');
  });

  // Criterio 2
  test('sin tipo o sin descripción sale el error de ese campo y no se abre', async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, BRUNO);
    let posts = 0;
    page.on('request', (sent) => {
      if (sent.method() === 'POST' && sent.url().endsWith('/incidencia')) posts += 1;
    });
    await login(page, BRUNO);
    const form = await openForm(page);
    const submit = form.getByRole('button', { name: 'Abrir incidencia' });
    const description = form.getByLabel('Descripción');

    // Vacío: los dos errores.
    await submit.click();
    await expect(form.getByRole('alert')).toHaveText([TYPE_ERROR, DESCRIPTION_ERROR]);
    await expect(description).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Solo descripción: solo el error del tipo.
    await description.fill('No ha llegado nadie');
    await submit.click();
    await expect(form.getByRole('alert')).toHaveText([TYPE_ERROR]);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Solo tipo, con la descripción en blanco: solo el error de la descripción.
    await form.getByRole('radio', { name: 'No ha llegado' }).check();
    await description.fill('   ');
    await submit.click();
    await expect(form.getByRole('alert')).toHaveText([DESCRIPTION_ERROR]);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Más de 2000 caracteres.
    await description.fill('a'.repeat(2001));
    await submit.click();
    await expect(form.getByRole('alert')).toHaveText([DESCRIPTION_ERROR]);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await form.getByRole('button', { name: 'Cancelar' }).click();
    await expect(form).toHaveCount(0);
    expect(posts).toBe(0);
    expect((await cafetera(request, token)).incident).toBeNull();
  });

  // Contrato de #449: solo sus tipos, solo con el alquiler en curso y solo quien es de la reserva.
  test('la API rechaza tipos, descripciones, personas y plazos que no tocan', async ({
    page,
    request,
  }) => {
    const brunoToken = await apiToken(request, BRUNO);
    const reservation = await cafetera(request, brunoToken);
    const post = (token: string, id: string, data: object) =>
      request.post(`${API_URL}/reservas/${id}/incidencia`, { headers: auth(token), data });

    for (const type of [undefined, 'damage', 'late_return', 'no_return']) {
      const response = await post(brunoToken, reservation.id, { type, description: 'Texto' });
      expect(response.status(), `Tipo ${type ?? 'vacío'}`).toBe(400);
      expect(await response.json()).toEqual({ error: TYPE_ERROR, field: 'type' });
    }
    for (const description of ['   ', 'a'.repeat(2001)]) {
      const response = await post(brunoToken, reservation.id, {
        type: 'arrived_damaged',
        description,
      });
      expect(response.status()).toBe(400);
      expect(await response.json()).toEqual({ error: DESCRIPTION_ERROR, field: 'description' });
    }
    const outsider = await post(await apiToken(request, ADMIN), reservation.id, {
      type: 'not_arrived',
      description: 'Texto',
    });
    expect(outsider.status()).toBe(403);
    expect((await cafetera(request, brunoToken)).incident).toBeNull();

    // Un alquiler de bruno que no está en curso: ni botón ni API.
    const other = (await reservations(request, brunoToken)).sent.find(
      (candidate) =>
        (candidate.status === 'paid' || candidate.status === 'finished') && !candidate.incident,
    );
    expect(other, 'bruno tiene otro alquiler pagado o finalizado en el seed').toBeTruthy();
    expect(other?.canOpenIncident).toBe(false);
    const outOfTime = await post(brunoToken, other?.id as string, {
      type: 'not_arrived',
      description: 'Texto',
    });
    expect(outOfTime.status()).toBe(409);

    await login(page, BRUNO);
    await page.goto('/mis-solicitudes');
    const otherCard = page
      .getByRole('region', { name: 'Enviadas' })
      .locator('.reservation-card')
      .filter({ has: page.locator(`a[href="/entregas/${other?.id}"]`) });
    await otherCard.locator('.reservation-card-toggle').click();
    await expect(otherCard.locator('.reservation-card-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(otherCard.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);
  });

  // Error
  test('si falla se avisa, se envía «No ha llegado» y no queda abierta', async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, BRUNO);
    const reservation = await cafetera(request, token);
    let body: unknown = null;
    await page.route(`**/api/reservas/${reservation.id}/incidencia`, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      body = route.request().postDataJSON();
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ error: 'Error interno' }),
      });
    });

    await login(page, BRUNO);
    const form = await openForm(page);
    await form.getByRole('radio', { name: 'No ha llegado' }).check();
    await form.getByLabel('Descripción').fill('  Nadie ha traído la cafetera.  ');
    await form.getByRole('button', { name: 'Abrir incidencia' }).click();

    const dialog = page.getByRole('dialog', { name: '¿Abrir una incidencia?' });
    await dialog.getByRole('button', { name: 'Abrir incidencia' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'No se ha podido abrir la incidencia. Inténtalo de nuevo.',
    );
    expect(body).toEqual({ type: 'not_arrived', description: 'Nadie ha traído la cafetera.' });
    await expect(dialog.getByRole('button', { name: 'Abrir incidencia' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Volver' }).click();
    await expect(dialog).toHaveCount(0);
    expect((await cafetera(request, token)).incident).toBeNull();
  });

  // Móvil
  test('a 390 px el formulario, los errores y la confirmación no tienen scroll horizontal', async ({
    page,
  }) => {
    await login(page, BRUNO);
    await page.setViewportSize(MOBILE);
    const form = await openForm(page);
    await form.getByRole('button', { name: 'Abrir incidencia' }).click();
    await expect(form.getByRole('alert')).toHaveCount(2);
    await expectNoHorizontalScroll(page);

    await form.getByRole('radio', { name: 'Ha llegado dañado' }).check();
    await form
      .getByLabel('Descripción')
      .fill('La cafetera ha llegado con el asa rota y sin la junta de goma. '.repeat(5));
    await form.getByRole('button', { name: 'Abrir incidencia' }).click();
    const dialog = page.getByRole('dialog', { name: '¿Abrir una incidencia?' });
    await expect(dialog).toBeVisible();
    await expectNoHorizontalScroll(page);
    const box = await dialog.boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(MOBILE.width);
    await expect(dialog.getByRole('button', { name: 'Abrir incidencia' })).toBeInViewport();
    await dialog.getByRole('button', { name: 'Volver' }).click();
    await expect(dialog).toHaveCount(0);
  });

  // Criterios 3 y 4. Cambia la BD: en local, `npm run db:seed` antes de repetirlo.
  test.describe('cambia la BD', () => {
    test.describe.configure({ retries: 0 });

    test('bruno abre «Ha llegado dañado», ana recibe el aviso y la ve el admin', async ({
      browser,
      page,
      request,
    }) => {
      const brunoToken = await apiToken(request, BRUNO);
      const anaToken = await apiToken(request, ANA);
      const adminToken = await apiToken(request, ADMIN);
      const reservation = await cafetera(request, brunoToken);
      const anaBefore = await notifications(request, anaToken);
      const brunoBefore = await notifications(request, brunoToken);
      const description = `La cafetera ha llegado sin la junta. Test ${Date.now()}`;

      await login(page, BRUNO);
      const form = await openForm(page);
      await form.getByRole('radio', { name: 'Ha llegado dañado' }).check();
      await form.getByLabel('Descripción').fill(description);
      await form.getByRole('button', { name: 'Abrir incidencia' }).click();

      const dialog = page.getByRole('dialog', { name: '¿Abrir una incidencia?' });
      await expect(dialog).toContainText(CAFETERA);
      await expect(dialog).toContainText('Ha llegado dañado');
      await expect(dialog).toContainText(description);
      await dialog.getByRole('button', { name: 'Abrir incidencia' }).click();
      await expect(dialog).toHaveCount(0);

      // Vuelve al alquiler, que muestra la incidencia y ya no el botón; también al recargar.
      const sent = card(page, 'Enviadas', CAFETERA);
      await expect(sent.getByRole('status')).toContainText(
        'Incidencia abierta · Ha llegado dañado',
      );
      await expect(sent.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);
      const reopened = await openCard(page, 'Enviadas');
      await expect(reopened.getByRole('status')).toContainText(
        'Incidencia abierta · Ha llegado dañado',
      );
      await expect(reopened.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);
      await page.setViewportSize(MOBILE);
      await expect(reopened.getByRole('status')).toBeVisible();
      await expectNoHorizontalScroll(page);

      for (const [token, section] of [
        [brunoToken, 'sent'],
        [anaToken, 'received'],
      ] as const) {
        const now = await cafetera(request, token, section);
        expect(now).toMatchObject({
          incident: { type: 'arrived_damaged' },
          canOpenIncident: false,
        });
      }

      // Una por alquiler, la pida quien la pida.
      for (const [token, type] of [
        [brunoToken, 'not_arrived'],
        [anaToken, 'damage'],
      ] as const) {
        const again = await request.post(`${API_URL}/reservas/${reservation.id}/incidencia`, {
          headers: auth(token),
          data: { type, description },
        });
        expect(again.status()).toBe(409);
        expect(await again.json()).toEqual({ error: ALREADY_OPEN });
      }

      // Un solo aviso, para ana y no para quien la abre.
      const anaAfter = await notifications(request, anaToken);
      expect(anaAfter.unreadCount).toBe(anaBefore.unreadCount + 1);
      const message = `bruno ha abierto una incidencia en el alquiler de ${CAFETERA}`;
      expect(anaAfter.notifications[0]).toMatchObject({
        type: 'incident_opened',
        message,
        reservationId: reservation.id,
        read: false,
      });
      expect((await notifications(request, brunoToken)).unreadCount).toBe(brunoBefore.unreadCount);

      const anaContext = await browser.newContext();
      const anaPage = await anaContext.newPage();
      await login(anaPage, ANA);
      await anaPage.getByRole('button', { name: /^Notificaciones/ }).click();
      const first = anaPage
        .getByRole('region', { name: 'Notificaciones' })
        .getByRole('list', { name: 'Nuevas', exact: true })
        .getByRole('listitem')
        .first();
      await expect(first).toContainText(message);
      await first.getByRole('link').click();
      await expect(anaPage).toHaveURL(
        new RegExp(`/mis-solicitudes\\?pestana=recibidas&solicitud=${reservation.id}$`),
      );
      const received = card(anaPage, 'Recibidas', CAFETERA);
      await expect(received.getByRole('status')).toContainText(
        'Incidencia abierta · Ha llegado dañado',
      );
      await expect(received.getByRole('button', { name: 'Abrir incidencia' })).toHaveCount(0);
      await anaPage.setViewportSize(MOBILE);
      await expect(received.getByRole('status')).toBeVisible();
      await expectNoHorizontalScroll(anaPage);
      await anaContext.close();

      const adminContext = await browser.newContext();
      const adminPage = await adminContext.newPage();
      await login(adminPage, ADMIN);
      const list = await request.get(`${API_URL}/admin/incidencias`, { headers: auth(adminToken) });
      expect(list.status()).toBe(200);
      expect(
        ((await list.json()) as { incidents: { item: { title: string } }[] }).incidents.find(
          (incident) => incident.item.title === CAFETERA,
        ),
      ).toMatchObject({ type: 'arrived_damaged', status: 'open' });
      await adminPage.goto('/admin/incidencias');
      const row = adminPage
        .getByRole('table', { name: 'Incidencias' })
        .locator('tbody tr')
        .filter({ hasText: CAFETERA });
      await expect(row.locator('td[data-label="Tipo"]')).toHaveText('Ha llegado dañado');
      await expect(row.locator('td[data-label="Estado"]')).toHaveText('Abierta');
      await adminContext.close();
    });
  });
});
