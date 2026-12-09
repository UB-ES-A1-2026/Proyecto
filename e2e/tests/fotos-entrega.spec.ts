// US-09.02 Fotos del estado antes de entregar el objeto (issue #77) · tests e2e de la tarea #511
// Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 08/12/2026
//
// Los casos de edición crean su propia reserva: bruno solicita el «Cortacésped eléctrico» de ana
// para un día aleatorio de dentro de 6 a 7 años y ana la acepta. Si la fecha está ocupada, se prueba
// otra (hasta cinco intentos). La reserva pagada del seed solo se consulta: es la que empieza antes
// entre las paid/in_progress/finished de bruno para ese objeto. La subida se simula porque la API
// devuelve 503 sin S3; las validaciones, permisos y fotos del seed se prueban contra la API real.
import { Buffer } from 'node:buffer';
import { test, expect, type APIRequestContext, type Page, type Route } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD };
const VECINO = { email: 'vecino1@rentit.test', password: PASSWORD };
const HOME_ITEM = 'Cortacésped eléctrico';
const RIDER_ITEM = 'Hidrolimpiadora Kärcher';
const TIME_PATTERN = /\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/;
const DAY_MS = 86_400_000;
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

type User = { email: string; password: string };
type ReservationSummary = {
  id: string;
  startDate: string;
  status: string;
  item: { title: string };
};
type StatePhoto = { id: string; order: number; url: string | null; createdAt: string };
type PhotoPhase = {
  photos: StatePhoto[];
  confirmedAt: string | null;
  canEdit: boolean;
};
type PhotoAction = 'subida' | 'foto' | 'confirmar' | 'inesperada';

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
  const body = (await response.json()) as { token: string };
  return body.token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function todayInSpain(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function farFutureDate(): string {
  return addDays(todayInSpain(), 6 * 365 + Math.floor(Math.random() * 365));
}

async function itemId(request: APIRequestContext, title: string): Promise<string> {
  const response = await request.get(`${API_URL}/objetos`, { params: { q: title } });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { items: { id: string; title: string }[] };
  const item = body.items.find((entry) => entry.title === title);
  expect(item, `No está «${title}»: falta el seed`).toBeTruthy();
  if (!item) throw new Error(`No está «${title}»: falta el seed`);
  return item.id;
}

async function createNewDelivery(request: APIRequestContext): Promise<string> {
  const brunoToken = await apiToken(request, BRUNO);
  const anaToken = await apiToken(request, ANA);
  const homeItemId = await itemId(request, HOME_ITEM);
  let createdId: string | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const startDate = farFutureDate();
    const created = await request.post(`${API_URL}/reservas`, {
      headers: auth(brunoToken),
      data: {
        itemId: homeItemId,
        startDate,
        endDate: startDate,
        deliveryMode: 'home',
        confirmationTokenId: 'ctoken_simulado',
      },
    });

    if (created.status() === 409) continue;
    expect(created.status()).toBe(201);
    const reservation = (await created.json()) as { id: string };
    createdId = reservation.id;
    break;
  }

  if (!createdId) {
    throw new Error('No se pudo crear una reserva libre para el Cortacésped tras cinco intentos.');
  }

  const accepted = await request.post(`${API_URL}/reservas/${createdId}/aceptar`, {
    headers: auth(anaToken),
  });
  expect(accepted.status()).toBe(200);
  expect(((await accepted.json()) as { status: string }).status).toBe('paid');

  const sentResponse = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(brunoToken),
  });
  expect(sentResponse.status()).toBe(200);
  const { sent } = (await sentResponse.json()) as { sent: ReservationSummary[] };
  expect(sent.find(({ id }) => id === createdId)?.status).toBe('paid');

  return createdId;
}

// Como en seguimiento-entrega.spec.ts: las reservas nuevas de años futuros no desplazan la del seed.
async function reservationId(
  request: APIRequestContext,
  renter: User,
  title: string,
): Promise<string> {
  const token = await apiToken(request, renter);
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  const { sent } = (await response.json()) as { sent: ReservationSummary[] };
  const [reservation] = sent
    .filter(
      ({ item, status }) =>
        item.title === title && ['paid', 'in_progress', 'finished'].includes(status),
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  expect(reservation, `No está la reserva pagada de «${title}»: falta el seed`).toBeTruthy();
  if (!reservation) throw new Error(`No está la reserva pagada de «${title}»: falta el seed`);
  return reservation.id;
}

async function openTracking(page: Page, id: string, title: string) {
  await page.goto(`/entregas/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: `Entrega de ${title}` })).toBeVisible();
}

type SimulatedPhoto = StatePhoto & { url: string };

async function installPhotoSimulation(page: Page, reservationId: string) {
  const basePath = `/api/entregas/${reservationId}/fotos`;
  const photos: SimulatedPhoto[] = [];
  const pendingUploads = new Set<string>();
  const postActions: PhotoAction[] = [];
  let nextId = 1;
  let confirmedAt: string | null = null;

  async function handleApi(route: Route) {
    const request = route.request();
    const method = request.method();
    const pathname = new URL(request.url()).pathname;

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }

    if (method === 'POST' && pathname.startsWith(`${basePath}/`)) {
      const action: PhotoAction = pathname.endsWith('/subida')
        ? 'subida'
        : pathname.endsWith('/entrega/confirmar')
          ? 'confirmar'
          : pathname.endsWith('/entrega')
            ? 'foto'
            : 'inesperada';
      postActions.push(action);
    }

    if (method === 'GET' && pathname === basePath) {
      const delivery: PhotoPhase = { photos, confirmedAt, canEdit: confirmedAt === null };
      await route.fulfill({ status: 200, headers: CORS_HEADERS, json: { delivery } });
      return;
    }

    if (method === 'POST' && pathname === `${basePath}/entrega/subida`) {
      const id = String(nextId++).padStart(12, '0');
      const key = `reservas/${reservationId}/entrega/${id}.png`;
      pendingUploads.add(key);
      await route.fulfill({
        status: 201,
        headers: CORS_HEADERS,
        json: {
          key,
          uploadUrl: `https://bucket.rentit.test/${id}.png`,
          expiresIn: 300,
        },
      });
      return;
    }

    if (method === 'POST' && pathname === `${basePath}/entrega`) {
      const body = JSON.parse(request.postData() ?? '{}') as { key?: unknown };
      if (typeof body.key !== 'string' || !pendingUploads.has(body.key)) {
        await route.fulfill({ status: 400, headers: CORS_HEADERS, json: { error: 'Clave no válida.' } });
        return;
      }

      pendingUploads.delete(body.key);
      const photoId = `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`;
      const order =
        Array.from({ length: 5 }, (_, index) => index + 1).find(
          (candidate) => !photos.some((photo) => photo.order === candidate),
        ) ?? 5;
      const photo: SimulatedPhoto = {
        id: photoId,
        order,
        url: `https://bucket.rentit.test/${photoId}.png`,
        createdAt: new Date().toISOString(),
      };
      photos.push(photo);
      await route.fulfill({ status: 201, headers: CORS_HEADERS, json: photo });
      return;
    }

    if (method === 'DELETE' && pathname.startsWith(`${basePath}/entrega/`)) {
      const photoId = pathname.split('/').at(-1);
      const index = photos.findIndex(({ id }) => id === photoId);
      if (index >= 0) photos.splice(index, 1);
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }

    if (method === 'POST' && pathname === `${basePath}/entrega/confirmar`) {
      confirmedAt = new Date().toISOString();
      const delivery: PhotoPhase = { photos, confirmedAt, canEdit: false };
      await route.fulfill({ status: 200, headers: CORS_HEADERS, json: { delivery } });
      return;
    }

    await route.continue();
  }

  async function handleBucket(route: Route) {
    const method = route.request().method();
    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
    } else if (method === 'PUT') {
      await route.fulfill({ status: 200, headers: CORS_HEADERS });
    } else if (method === 'GET') {
      await route.fulfill({
        status: 200,
        headers: CORS_HEADERS,
        contentType: 'image/png',
        body: PNG_1PX,
      });
    } else {
      await route.continue();
    }
  }

  await page.route(new RegExp(`${basePath}(?:/.*)?$`), handleApi);
  await page.route('https://bucket.rentit.test/**', handleBucket);
  return { photos, postActions };
}

test.describe('US-09.02 Fotos del estado antes de entregar el objeto', () => {
  // Criterio 1
  test('ana ve las fotos antes de confirmar una entrega nueva', async ({ page, request }) => {
    const id = await createNewDelivery(request);
    await login(page, ANA);
    await openTracking(page, id, HOME_ITEM);

    const photos = page.getByRole('region', { name: 'Fotos de la entrega' });
    await expect(photos.getByRole('heading', { level: 2, name: 'Fotos de la entrega' })).toBeVisible();
    await expect(photos.getByText('0 de 5', { exact: true })).toBeVisible();
    await expect(photos.getByText(
      'Antes de entregar el objeto, sube de 1 a 5 fotos de cómo está. Hasta que las confirmes, bruno no podrá marcar «Ya tengo el objeto».',
      { exact: true },
    )).toBeVisible();
    await expect(
      photos.getByText('JPG, PNG o WebP, de 5 MB como máximo cada una.', { exact: true }),
    ).toBeVisible();
    await expect(photos.getByLabel('Subir fotos')).toBeEnabled();
    await expect(photos.getByRole('button', { name: 'Confirmar fotos' })).toBeEnabled();
  });

  // Decisión
  test('bruno espera las fotos y la API no le deja marcar que tiene el objeto', async ({
    page,
    request,
  }) => {
    const id = await createNewDelivery(request);
    await login(page, BRUNO);
    await openTracking(page, id, HOME_ITEM);

    await expect(page.getByRole('region', { name: 'Fotos de la entrega' })).toHaveCount(0);
    await expect(
      page.getByText(
        'ana todavía no ha subido las fotos del estado. Cuando las confirme, podrás marcar que ya tienes el objeto.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ya tengo el objeto' })).toBeDisabled();

    const response = await request.post(`${API_URL}/entregas/${id}/recibida`, {
      headers: auth(await apiToken(request, BRUNO)),
    });
    expect(response.status()).toBe(409);
    expect(await response.json()).toEqual({
      error: 'El propietario todavía no ha subido las fotos del estado.',
    });
  });

  // Criterio 2
  test('ana sube, quita y confirma hasta cinco fotos', async ({ page, request }) => {
    const id = await createNewDelivery(request);
    await login(page, ANA);
    const simulation = await installPhotoSimulation(page, id);
    await openTracking(page, id, HOME_ITEM);
    const photos = page.getByRole('region', { name: 'Fotos de la entrega' });
    const picker = photos.getByLabel('Subir fotos');

    await picker.setInputFiles([
      { name: 'mesa-1.png', mimeType: 'image/png', buffer: PNG_1PX },
      { name: 'mesa-2.png', mimeType: 'image/png', buffer: PNG_1PX },
    ]);
    await expect(photos.getByText('2 de 5', { exact: true })).toBeVisible();
    await expect(photos.getByAltText('Foto 1 del estado del objeto')).toBeVisible();
    await expect(photos.getByAltText('Foto 2 del estado del objeto')).toBeVisible();
    await expect(photos.locator('.tracking-photo-time').first()).toHaveText(TIME_PATTERN);
    expect(simulation.postActions).toEqual(['subida', 'foto', 'subida', 'foto']);

    await photos.getByRole('button', { name: 'Quitar la foto 1' }).click();
    await expect(photos.getByText('1 de 5', { exact: true })).toBeVisible();
    expect(simulation.photos.map(({ order }) => order)).toEqual([2]);

    await photos.getByLabel('Subir fotos').setInputFiles(
      Array.from({ length: 5 }, (_, index) => ({
        name: `extra-${index + 1}.png`,
        mimeType: 'image/png',
        buffer: PNG_1PX,
      })),
    );
    await expect(photos.getByRole('alert')).toContainText('Ya hay 5 fotos, que es el máximo.');
    await expect(photos.getByText('5 de 5', { exact: true })).toBeVisible();
    await expect(photos.getByLabel('Subir fotos')).toBeDisabled();

    await photos.getByRole('button', { name: 'Confirmar fotos' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirmar fotos' });
    await expect(dialog).toContainText('¿Confirmas estas 5 fotos? Después ya no se pueden cambiar');
    await dialog.getByRole('button', { name: 'Sí, confirmar' }).click();

    await expect(photos.getByRole('status')).toContainText(
      'Fotos confirmadas. Ya puedes entregar el objeto.',
    );
    await expect(photos.getByText(/^Confirmadas el \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/)).toBeVisible();
    await expect(photos.getByRole('button', { name: /Quitar la foto/ })).toHaveCount(0);
    await expect(photos.getByText('Subir fotos', { exact: true })).toHaveCount(0);
    await expect(photos.getByRole('button', { name: 'Confirmar fotos' })).toHaveCount(0);
    expect(simulation.postActions.filter((action) => action === 'confirmar')).toHaveLength(1);
  });

  // Criterio 3
  test('sin fotos o con un GIF se muestran los errores y la API valida la subida', async ({
    page,
    request,
  }) => {
    const id = await createNewDelivery(request);
    const anaToken = await apiToken(request, ANA);
    await login(page, ANA);
    await openTracking(page, id, HOME_ITEM);
    const photos = page.getByRole('region', { name: 'Fotos de la entrega' });
    const photoRequests: string[] = [];
    page.on('request', (sent) => {
      if (new URL(sent.url()).pathname.startsWith(`/api/entregas/${id}/fotos/`)) {
        photoRequests.push(sent.url());
      }
    });

    await photos.getByRole('button', { name: 'Confirmar fotos' }).click();
    await expect(photos.getByRole('alert')).toHaveText('Sube al menos una foto.');
    await expect(page.getByRole('dialog', { name: 'Confirmar fotos' })).toHaveCount(0);

    await photos.getByLabel('Subir fotos').setInputFiles({
      name: 'foto.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a'),
    });
    await expect(photos.getByRole('alert')).toHaveText(
      '«foto.gif»: Solo se pueden subir fotos JPG, PNG o WebP.',
    );
    await expect(photos.getByText('0 de 5', { exact: true })).toBeVisible();
    expect(photoRequests).toEqual([]);

    const headers = auth(anaToken);
    const emptyConfirm = await request.post(
      `${API_URL}/entregas/${id}/fotos/entrega/confirmar`,
      { headers },
    );
    expect(emptyConfirm.status()).toBe(400);
    expect(await emptyConfirm.json()).toMatchObject({ error: 'Sube al menos una foto.' });

    const gifUpload = await request.post(`${API_URL}/entregas/${id}/fotos/entrega/subida`, {
      headers,
      data: { contentType: 'image/gif', size: 6 },
    });
    expect(gifUpload.status()).toBe(400);
    expect(await gifUpload.json()).toMatchObject({
      error: 'Solo se pueden subir fotos JPG, PNG o WebP.',
    });

    const oversizedUpload = await request.post(
      `${API_URL}/entregas/${id}/fotos/entrega/subida`,
      { headers, data: { contentType: 'image/png', size: 5 * 1024 * 1024 + 1 } },
    );
    expect(oversizedUpload.status()).toBe(400);
    expect(await oversizedUpload.json()).toMatchObject({
      error: 'La foto no puede ocupar más de 5 MB.',
    });
  });

  // Error
  test('si falla la subida, se puede reintentar o quitar el fichero', async ({ page, request }) => {
    const id = await createNewDelivery(request);
    await login(page, ANA);
    let attempts = 0;
    await page.route(new RegExp(`/api/entregas/${id}/fotos/entrega/subida$`), async (route) => {
      if (route.request().method() === 'POST') {
        attempts++;
        await route.fulfill({
          status: 503,
          headers: CORS_HEADERS,
          json: { error: 'La subida de fotos no está disponible en este momento.' },
        });
      } else {
        await route.continue();
      }
    });
    await openTracking(page, id, HOME_ITEM);
    const photos = page.getByRole('region', { name: 'Fotos de la entrega' });

    await photos.getByLabel('Subir fotos').setInputFiles({
      name: 'mesa.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    });
    const row = photos.locator('.tracking-photo').filter({ hasText: 'mesa.png' });
    await expect(row.getByRole('alert')).toHaveText(
      'La subida de fotos no está disponible en este momento.',
    );

    await row.getByRole('button', { name: 'Reintentar' }).click();
    await expect.poll(() => attempts).toBe(2);
    await expect(row.getByRole('alert')).toHaveText(
      'La subida de fotos no está disponible en este momento.',
    );
    await row.getByRole('button', { name: 'Quitar mesa.png' }).click();
    await expect(photos.locator('.tracking-photo')).toHaveCount(0);
  });

  // Criterio 4
  test('las fotos confirmadas del seed tienen fecha y ya no se pueden cambiar', async ({
    page,
    request,
  }) => {
    const id = await reservationId(request, BRUNO, HOME_ITEM);
    const anaToken = await apiToken(request, ANA);
    await login(page, ANA);
    await openTracking(page, id, HOME_ITEM);

    const photos = page.getByRole('region', { name: 'Fotos de la entrega' });
    await expect(photos.getByText(/^Confirmadas el \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/)).toBeVisible();
    await expect(photos.getByText('Foto 1', { exact: true })).toBeVisible();
    await expect(photos.locator('.tracking-photo-time').first()).toHaveText(TIME_PATTERN);
    await expect(photos.getByText(/^\d de 5$/)).toHaveCount(0);
    await expect(photos.getByText('Subir fotos', { exact: true })).toHaveCount(0);
    await expect(photos.getByRole('button', { name: /Quitar la foto/ })).toHaveCount(0);
    await expect(photos.getByRole('button', { name: 'Confirmar fotos' })).toHaveCount(0);

    const headers = auth(anaToken);
    const read = await request.get(`${API_URL}/entregas/${id}/fotos`, { headers });
    expect(read.status()).toBe(200);
    const { delivery } = (await read.json()) as { delivery: PhotoPhase };
    expect(delivery.canEdit).toBe(false);
    expect(delivery.confirmedAt).toBeTruthy();
    expect(delivery.photos.length).toBeGreaterThan(0);

    const upload = await request.post(`${API_URL}/entregas/${id}/fotos/entrega/subida`, {
      headers,
      data: { contentType: 'image/png', size: PNG_1PX.length },
    });
    expect(upload.status()).toBe(409);
    expect(await upload.json()).toEqual({
      error: 'Las fotos ya están confirmadas y no se pueden cambiar.',
    });

    const remove = await request.delete(
      `${API_URL}/entregas/${id}/fotos/entrega/${delivery.photos[0].id}`,
      { headers },
    );
    expect(remove.status()).toBe(409);
    expect(await remove.json()).toEqual({
      error: 'Las fotos ya están confirmadas y no se pueden cambiar.',
    });

    const confirm = await request.post(
      `${API_URL}/entregas/${id}/fotos/entrega/confirmar`,
      { headers },
    );
    expect(confirm.status()).toBe(409);
    expect(await confirm.json()).toEqual({
      error: 'Las fotos ya están confirmadas y no se pueden cambiar.',
    });
  });

  // Criterio 5
  test('bruno ve las fotos confirmadas por ana y la API no le deja subir otras', async ({
    page,
    request,
  }) => {
    const id = await reservationId(request, BRUNO, HOME_ITEM);
    await login(page, BRUNO);
    await openTracking(page, id, HOME_ITEM);

    const photos = page.getByRole('region', { name: 'Fotos de la entrega' });
    await expect(
      photos.getByText(/^Confirmadas por ana el \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/),
    ).toBeVisible();
    await expect(photos.getByText('Foto 1', { exact: true })).toBeVisible();
    await expect(photos.getByText('Subir fotos', { exact: true })).toHaveCount(0);
    await expect(photos.getByRole('button', { name: /Quitar la foto/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ya tengo el objeto' })).toBeEnabled();

    const brunoToken = await apiToken(request, BRUNO);
    const headers = auth(brunoToken);
    const read = await request.get(`${API_URL}/entregas/${id}/fotos`, { headers });
    expect(read.status()).toBe(200);
    const { delivery } = (await read.json()) as { delivery: PhotoPhase };
    expect(delivery.photos.length).toBeGreaterThan(0);
    expect(delivery.canEdit).toBe(false);

    const upload = await request.post(`${API_URL}/entregas/${id}/fotos/entrega/subida`, {
      headers,
      data: { contentType: 'image/png', size: PNG_1PX.length },
    });
    expect(upload.status()).toBe(403);
    expect(await upload.json()).toEqual({
      error: 'Solo el propietario puede subir las fotos del estado.',
    });
  });

  // Permisos
  test('el rider y otra cuenta no pueden ver las fotos de la entrega', async ({ request }) => {
    const riderReservation = await reservationId(request, BRUNO, RIDER_ITEM);
    const riderPhotos = await request.get(
      `${API_URL}/entregas/${riderReservation}/fotos`,
      { headers: auth(await apiToken(request, DANI)) },
    );
    expect(riderPhotos.status()).toBe(403);
    expect(await riderPhotos.json()).toEqual({
      error: 'Solo las personas de esta reserva pueden ver las fotos del estado.',
    });

    const homeReservation = await reservationId(request, BRUNO, HOME_ITEM);
    const neighbourPhotos = await request.get(
      `${API_URL}/entregas/${homeReservation}/fotos`,
      { headers: auth(await apiToken(request, VECINO)) },
    );
    expect(neighbourPhotos.status()).toBe(403);
    expect(await neighbourPhotos.json()).toEqual({
      error: 'Solo las personas de esta reserva y su rider pueden ver la entrega.',
    });

    const ownerPhotos = await request.get(`${API_URL}/entregas/${homeReservation}/fotos`, {
      headers: auth(await apiToken(request, ANA)),
    });
    expect(ownerPhotos.status()).toBe(200);
  });
});
