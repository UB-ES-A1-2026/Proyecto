/**
 * US-09.03 Fotos del estado al recibir el objeto devuelto (issue #448) · tests e2e de la tarea #514
 * Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 09/12/2026
 *
 * Datos del seed:
 * - «Máquina de palomitas», de bruno y alquilada por ana, finalizada con fotos confirmadas.
 * - «Cortacésped eléctrico», de ana y alquilado por bruno, pagado y todavía no devuelto.
 * Los tests 1, 2 y la pantalla del 4 simulan el bucket y la API de fotos de la palomitas porque
 * el entorno sin S3 responde 503 a las subidas y el seed no contiene devoluciones editables ni
 * fuera de plazo. El seguimiento real se lee siempre por su API. Los tests 3 y el 4 por API usan
 * el backend real y no crean ni confirman una devolución.
 */
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const POPCORN = 'Máquina de palomitas';
const LAWNMOWER = 'Cortacésped eléctrico';
const DATE_TIME = /\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/;
const CORS = { 'Access-Control-Allow-Origin': '*' };
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

type User = { email: string; password: string };
type StatePhotoPhase = {
  photos: {
    id: string;
    order: number;
    url: string | null;
    createdAt: string;
  }[];
  confirmedAt: string | null;
  canEdit: boolean;
  editableUntil?: string | null;
};
type StatePhotoApi = { delivery: StatePhotoPhase; return: StatePhotoPhase };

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

async function reservationId(
  request: APIRequestContext,
  renter: User,
  title: string,
): Promise<string> {
  const token = await apiToken(request, renter);
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  const { sent } = await response.json();
  const [reservation] = sent
    .filter(
      (candidate: { item: { title: string }; status: string }) =>
        candidate.item.title === title &&
        ['paid', 'in_progress', 'finished'].includes(candidate.status),
    )
    .sort((a: { startDate: string }, b: { startDate: string }) =>
      a.startDate.localeCompare(b.startDate),
    );
  expect(reservation, `No está la reserva pagada de «${title}»: falta el seed`).toBeTruthy();
  return reservation.id as string;
}

async function openTracking(page: Page, id: string, title: string) {
  await page.goto(`/entregas/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: `Entrega de ${title}` })).toBeVisible();
}

async function returnedAt(
  request: APIRequestContext,
  token: string,
  reservationId: string,
): Promise<string> {
  const response = await request.get(`${API_URL}/entregas/${reservationId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  const tracking = await response.json();
  expect(tracking.returnedAt).toBeTruthy();
  return tracking.returnedAt as string;
}

async function routeStatePhotos(
  page: Page,
  id: string,
  initial: StatePhotoApi,
  onPost: (label: 'subida' | 'foto') => void = () => {},
) {
  let state = initial;
  let nextId = 1;
  const photosUrl = new RegExp(`/api/entregas/${id}/fotos(?:/.*)?$`);

  await page.route(photosUrl, async (route) => {
    const request = route.request();
    const url = request.url();
    const method = request.method();

    if (method === 'GET' && /\/fotos$/.test(url)) {
      await route.fulfill({ status: 200, headers: CORS, json: state });
      return;
    }
    if (method === 'POST' && /\/devolucion\/subida$/.test(url)) {
      onPost('subida');
      await route.fulfill({
        status: 201,
        headers: CORS,
        json: {
          key: `reservas/${id}/devolucion/foto-${nextId}.png`,
          uploadUrl: `https://bucket.rentit.test/foto-${nextId}.png`,
          expiresIn: 300,
        },
      });
      return;
    }
    if (method === 'PUT') {
      await route.fulfill({ status: 200, headers: CORS });
      return;
    }
    if (method === 'POST' && /\/devolucion$/.test(url)) {
      onPost('foto');
      const photo = {
        id: `foto-devolucion-${nextId}`,
        order: state.return.photos.length + 1,
        url: `https://bucket.rentit.test/foto-${nextId}.png`,
        createdAt: new Date().toISOString(),
      };
      nextId += 1;
      state = {
        ...state,
        return: { ...state.return, photos: [...state.return.photos, photo] },
      };
      await route.fulfill({ status: 201, headers: CORS, json: photo });
      return;
    }
    if (method === 'DELETE' && /\/devolucion\/[^/]+$/.test(url)) {
      const photoId = url.split('/').at(-1);
      state = {
        ...state,
        return: {
          ...state.return,
          photos: state.return.photos.filter((photo) => photo.id !== photoId),
        },
      };
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    if (method === 'POST' && /\/devolucion\/confirmar$/.test(url)) {
      const confirmedAt = new Date().toISOString();
      state = {
        delivery: state.delivery,
        return: { ...state.return, confirmedAt, canEdit: false, editableUntil: null },
      };
      await route.fulfill({ status: 200, headers: CORS, json: state });
      return;
    }
    await route.abort();
  });

  await page.route('https://bucket.rentit.test/**', async (route) => {
    await route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'image/png',
      body: PNG_1PX,
    });
  });
}

test.describe('US-09.03 Fotos del estado al recibir el objeto devuelto', () => {
  // Criterio 1
  // Criterio 2
  // Criterio 3
  test('bruno puede subir, quitar y confirmar las fotos junto a las de la entrega', async ({
    page,
    request,
  }) => {
    const id = await reservationId(request, ANA, POPCORN);
    const brunoToken = await apiToken(request, BRUNO);
    const returnedAtReal = await returnedAt(request, brunoToken, id);
    const editableUntil = new Date(
      Date.parse(returnedAtReal) + 48 * 60 * 60 * 1000,
    ).toISOString();
    const createdAt = returnedAtReal;
    const initial: StatePhotoApi = {
      delivery: {
        photos: [
          {
            id: 'foto-entrega',
            order: 1,
            url: 'https://bucket.rentit.test/entrega.png',
            createdAt,
          },
        ],
        confirmedAt: createdAt,
        canEdit: false,
      },
      return: {
        photos: [],
        confirmedAt: null,
        canEdit: true,
        editableUntil,
      },
    };

    const postLabels: ('subida' | 'foto')[] = [];
    const deletions: string[] = [];
    const deliveryRequests: string[] = [];
    page.on('request', (sent) => {
      if (sent.url().includes(`/api/entregas/${id}/fotos/entrega`)) {
        deliveryRequests.push(`${sent.method()} ${sent.url()}`);
      }
      if (sent.url().includes(`/api/entregas/${id}/fotos`)) {
        const method = sent.method();
        const url = sent.url();
        if (method === 'DELETE') deletions.push(url);
      }
    });
    await routeStatePhotos(page, id, initial, (label) => postLabels.push(label));

    await login(page, BRUNO);
    await openTracking(page, id, POPCORN);

    const delivery = page.getByRole('region', { name: 'Fotos de la entrega' });
    const returned = page.getByRole('region', { name: 'Fotos de la devolución' });
    await expect(delivery.getByRole('heading', { name: 'Fotos de la entrega' })).toBeVisible();
    await expect(delivery.getByText(/Confirmadas el/)).toContainText(DATE_TIME);
    await expect(delivery.getByAltText('Foto 1 del estado del objeto')).toBeVisible();
    await expect(returned.getByRole('heading', { name: 'Fotos de la devolución' })).toBeVisible();
    await expect(returned.getByText('0 de 5')).toBeVisible();
    await expect(returned.getByText(/Sube de 1 a 5 fotos de cómo ha vuelto el objeto/)).toBeVisible();
    await expect(returned.getByText(/Tienes hasta el \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/)).toBeVisible();
    await expect(returned.getByLabel('Subir fotos')).toBeVisible();

    await returned
      .getByLabel('Subir fotos')
      .setInputFiles([
        { name: 'devolucion-1.png', mimeType: 'image/png', buffer: PNG_1PX },
        { name: 'devolucion-2.png', mimeType: 'image/png', buffer: PNG_1PX },
      ]);
    await expect(returned.getByText('2 de 5')).toBeVisible();
    await expect(returned.getByAltText('Foto 2 de la devolución')).toBeVisible();

    await returned.getByRole('button', { name: 'Quitar la foto 1' }).click();
    await expect(returned.getByText('1 de 5')).toBeVisible();
    expect(postLabels).toEqual(['subida', 'foto', 'subida', 'foto']);
    expect(deletions).toHaveLength(1);

    await returned.getByRole('button', { name: 'Confirmar fotos' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirmar fotos' });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(
        '¿Confirmas esta foto? Después ya no se pueden cambiar',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Sí, confirmar' }).click();

    await expect(returned.getByRole('status').filter({ hasText: 'Fotos confirmadas.' })).toBeVisible();
    await expect(returned.getByText(/Confirmadas el/)).toContainText(DATE_TIME);
    await expect(returned.getByLabel('Subir fotos')).toHaveCount(0);
    await expect(returned.getByRole('button', { name: /Quitar la foto/ })).toHaveCount(0);

    expect(deliveryRequests).toEqual([]);
  });

  // Error
  test('sin fotos o con un GIF muestra errores y no confirma', async ({ page, request }) => {
    const id = await reservationId(request, ANA, POPCORN);
    const brunoToken = await apiToken(request, BRUNO);
    const returnedAtReal = await returnedAt(request, brunoToken, id);
    const initial: StatePhotoApi = {
      delivery: {
        photos: [],
        confirmedAt: null,
        canEdit: false,
      },
      return: {
        photos: [],
        confirmedAt: null,
        canEdit: true,
        editableUntil: new Date(
          Date.parse(returnedAtReal) + 48 * 60 * 60 * 1000,
        ).toISOString(),
      },
    };
    const mutatingRequests: string[] = [];
    page.on('request', (sent) => {
      if (sent.url().includes(`/api/entregas/${id}/fotos`) && sent.method() !== 'GET') {
        mutatingRequests.push(`${sent.method()} ${sent.url()}`);
      }
    });
    await routeStatePhotos(page, id, initial);

    await login(page, BRUNO);
    await openTracking(page, id, POPCORN);
    const returned = page.getByRole('region', { name: 'Fotos de la devolución' });
    await returned.getByRole('button', { name: 'Confirmar fotos' }).click();
    await expect(returned.getByRole('alert')).toHaveText('Sube al menos una foto.');
    await expect(page.getByRole('dialog', { name: 'Confirmar fotos' })).toHaveCount(0);

    await returned
      .getByLabel('Subir fotos')
      .setInputFiles({
        name: 'vuelta.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('GIF89a'),
      });
    await expect(returned.getByRole('alert')).toHaveText(
      '«vuelta.gif»: Solo se pueden subir fotos JPG, PNG o WebP.',
    );
    expect(mutatingRequests).toEqual([]);
  });

  // Criterio 4
  test('las fotos confirmadas son reales y las ve el arrendatario sin poder cambiarlas', async ({
    page,
    browser,
    request,
  }) => {
    const id = await reservationId(request, ANA, POPCORN);

    await login(page, BRUNO);
    await openTracking(page, id, POPCORN);
    const ownerReturn = page.getByRole('region', { name: 'Fotos de la devolución' });
    await expect(ownerReturn.getByText(/Confirmadas el/)).toContainText(DATE_TIME);
    await expect(ownerReturn.getByText('Foto 1')).toBeVisible();
    await expect(ownerReturn.locator('.tracking-photo-time')).toHaveText(DATE_TIME);
    await expect(ownerReturn.getByLabel('Subir fotos')).toHaveCount(0);
    await expect(ownerReturn.getByRole('button', { name: /Quitar la foto/ })).toHaveCount(0);
    await expect(ownerReturn.getByRole('button', { name: 'Confirmar fotos' })).toHaveCount(0);

    const brunoToken = await apiToken(request, BRUNO);
    const confirmedUpload = await request.post(
      `${API_URL}/entregas/${id}/fotos/devolucion/subida`,
      {
        headers: { Authorization: `Bearer ${brunoToken}` },
        data: { contentType: 'image/png', size: 100 },
      },
    );
    expect(confirmedUpload.status()).toBe(409);
    expect(await confirmedUpload.json()).toEqual({
      error: 'Las fotos ya están confirmadas y no se pueden cambiar.',
    });

    const renterContext = await browser.newContext();
    const renterPage = await renterContext.newPage();
    await login(renterPage, ANA);
    await openTracking(renterPage, id, POPCORN);
    const renterReturn = renterPage.getByRole('region', { name: 'Fotos de la devolución' });
    const renterDelivery = renterPage.getByRole('region', { name: 'Fotos de la entrega' });
    await expect(renterReturn.getByText(/Confirmadas por bruno el/)).toContainText(DATE_TIME);
    await expect(renterDelivery.getByText(/Confirmadas por bruno el/)).toContainText(DATE_TIME);
    await expect(renterReturn.getByLabel('Subir fotos')).toHaveCount(0);

    const anaToken = await apiToken(request, ANA);
    const renterPhotos = await request.get(`${API_URL}/entregas/${id}/fotos`, {
      headers: { Authorization: `Bearer ${anaToken}` },
    });
    expect(renterPhotos.status()).toBe(200);
    const renterData = await renterPhotos.json();
    expect(renterData.return.photos.length).toBeGreaterThan(0);
    expect(renterData.return.confirmedAt).not.toBeNull();
    expect(renterData.return.canEdit).toBe(false);

    const forbiddenUpload = await request.post(
      `${API_URL}/entregas/${id}/fotos/devolucion/subida`,
      {
        headers: { Authorization: `Bearer ${anaToken}` },
        data: { contentType: 'image/png', size: 100 },
      },
    );
    expect(forbiddenUpload.status()).toBe(403);
    expect(await forbiddenUpload.json()).toEqual({
      error: 'Solo el propietario puede subir las fotos del estado.',
    });
    await renterContext.close();
  });

  // Criterio 5
  test('pasadas las 48 h no se pueden subir ni editar las fotos', async ({
    page,
    request,
  }) => {
    const lawnmowerId = await reservationId(request, BRUNO, LAWNMOWER);
    const anaToken = await apiToken(request, ANA);
    const notReturnedUpload = await request.post(
      `${API_URL}/entregas/${lawnmowerId}/fotos/devolucion/subida`,
      {
        headers: { Authorization: `Bearer ${anaToken}` },
        data: { contentType: 'image/png', size: 100 },
      },
    );
    expect(notReturnedUpload.status()).toBe(409);
    expect(await notReturnedUpload.json()).toEqual({
      error: 'Las fotos de la devolución se suben en las 48 h siguientes a la devolución.',
    });

    const popcornId = await reservationId(request, ANA, POPCORN);
    const brunoToken = await apiToken(request, BRUNO);
    const returnedAtReal = await returnedAt(request, brunoToken, popcornId);
    const outside: StatePhotoApi = {
      delivery: {
        photos: [
          {
            id: 'foto-entrega',
            order: 1,
            url: 'https://bucket.rentit.test/entrega.png',
            createdAt: returnedAtReal,
          },
        ],
        confirmedAt: returnedAtReal,
        canEdit: false,
      },
      return: {
        photos: [],
        confirmedAt: null,
        canEdit: false,
        editableUntil: null,
      },
    };
    await routeStatePhotos(page, popcornId, outside);
    await page.clock.setFixedTime(new Date(Date.parse(returnedAtReal) + 72 * 60 * 60 * 1000));

    await login(page, BRUNO);
    await openTracking(page, popcornId, POPCORN);
    const returned = page.getByRole('region', { name: 'Fotos de la devolución' });
    await expect(returned.getByText(/El plazo para subir las fotos terminó el/)).toContainText(
      DATE_TIME,
    );
    await expect(returned.getByLabel('Subir fotos')).toHaveCount(0);
    await expect(returned.getByRole('button', { name: 'Confirmar fotos' })).toHaveCount(0);
  });
});
