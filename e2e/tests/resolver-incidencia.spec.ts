// US-11.04 Resolver una incidencia desde el panel (issue #450) · tests e2e de la tarea #517
// Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 10/12/2026
//
// Datos del seed: la «Máquina de palomitas» de bruno fue devuelta ayer por ana, tiene la fianza
// cobrada y una incidencia abierta con una foto de entrega sin URL. La de la carpa puede aparecer
// también si antes se ejecutó abrir-incidencia.spec.ts. Los tests solo identifican las palomitas.
// El último test cambia la BD y resuelve las palomitas de verdad con «Dar la fianza al propietario».
// En local, ejecuta `npm run db:seed` antes de repetirlo.
//
// Sin S3 no hay URL de foto: el test real espera «Foto no disponible». El test 3 simula las dos
// fotos con rutas y un PNG de 1 px. El test 5 simula un fallo 502 de la pasarela.
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const NEIGHBOR = { email: 'vecino1@rentit.test', password: PASSWORD };
const ITEM = 'Máquina de palomitas';
const ALREADY_RESOLVED = 'Esta incidencia ya está resuelta.';
const DEPOSIT_FAILED = 'No se ha podido mover la fianza. Inténtalo de nuevo.';

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

type Credentials = { email: string; password: string };
type IncidentUser = { id: string; username: string };
type IncidentPhoto = { id: string; url: string | null; createdAt: string };
type IncidentSummary = {
  id: string;
  item: { id: string; title: string };
  owner: IncidentUser;
  renter: IncidentUser;
  type: string;
  createdAt: string;
  status: 'open' | 'resolved';
};
type IncidentDetail = IncidentSummary & {
  description: string;
  photos: { delivery: IncidentPhoto[]; return: IncidentPhoto[] };
  resolution: { decision: 'refund_renter' | 'pay_owner'; comment: string; resolvedAt: string } | null;
};
type Notice = {
  type: string;
  message: string;
  reservationId: string;
  read: boolean;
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
  await expect(page).not.toHaveURL(/\/login$/);
}

async function apiToken(request: APIRequestContext, user: Credentials): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function incidents(request: APIRequestContext, token: string): Promise<IncidentSummary[]> {
  const response = await request.get(`${API_URL}/admin/incidencias`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { incidents: IncidentSummary[] }).incidents;
}

async function incidentDetail(
  request: APIRequestContext,
  token: string,
  id: string,
): Promise<IncidentDetail> {
  const response = await request.get(`${API_URL}/admin/incidencias/${id}`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as IncidentDetail;
}

async function findPopcorn(request: APIRequestContext, token: string): Promise<IncidentSummary> {
  const list = await incidents(request, token);
  const found = list.find((incident) => incident.item.title === ITEM);
  expect(found, `Falta la incidencia de «${ITEM}»`).toBeTruthy();
  return found as IncidentSummary;
}

async function notifications(
  request: APIRequestContext,
  token: string,
): Promise<{ unreadCount: number; notifications: Notice[] }> {
  const response = await request.get(`${API_URL}/notificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()) as { unreadCount: number; notifications: Notice[] };
}

async function formatDate(page: Page, iso: string): Promise<string> {
  return page.evaluate(
    (value) =>
      new Intl.DateTimeFormat('es-ES', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(value)),
    iso,
  );
}

async function formatDateTime(page: Page, iso: string): Promise<string> {
  return page.evaluate(
    (value) =>
      new Intl.DateTimeFormat('es-ES', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(value)),
    iso,
  );
}

async function openPopcorn(page: Page, id: string) {
  await page.goto('/admin/incidencias');
  await page.getByRole('table', { name: 'Incidencias' }).getByRole('button', { name: ITEM }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/incidencias$`));
  await expect(page.getByRole('article', { name: '' }).filter({ hasText: ITEM })).toBeVisible();
  await expect(page.locator('.admin-incident')).toBeVisible();
  expect(id).toBeTruthy();
}

test.describe('US-11.04 Resolver una incidencia desde el panel', () => {
  test.use({ reducedMotion: 'reduce' });

  // Criterio 1
  test('la lista sale primero por estado y solo el admin puede verla', async ({
    browser,
    page,
    request,
  }) => {
    const adminToken = await apiToken(request, ADMIN);
    const list = await incidents(request, adminToken);
    const popcorn = list.find((incident) => incident.item.title === ITEM);
    expect(popcorn).toMatchObject({
      owner: { username: 'bruno' },
      renter: { username: 'ana' },
      type: 'damage',
      status: 'open',
    });

    let listSeenResolved = false;
    for (const incident of list) {
      if (incident.status === 'resolved') listSeenResolved = true;
      if (listSeenResolved) expect(incident.status).toBe('resolved');
    }
    for (let index = 1; index < list.length; index += 1) {
      if (list[index - 1].status === list[index].status) {
        expect(Date.parse(list[index - 1].createdAt)).toBeGreaterThanOrEqual(
          Date.parse(list[index].createdAt),
        );
      }
    }

    for (const user of [BRUNO, NEIGHBOR]) {
      const forbidden = await request.get(`${API_URL}/admin/incidencias`, {
        headers: auth(await apiToken(request, user)),
      });
      expect(forbidden.status()).toBe(403);
      expect(await forbidden.json()).toEqual({
        error: 'Solo un admin puede ver y resolver las incidencias.',
      });
    }

    const brunoContext = await browser.newContext();
    const brunoPage = await brunoContext.newPage();
    await login(brunoPage, BRUNO);
    await brunoPage.goto('/admin/incidencias');
    await expect(brunoPage).toHaveURL(/\/$/);
    await expect(brunoPage.getByRole('heading', { level: 1, name: 'Incidencias' })).toHaveCount(0);
    await brunoContext.close();

    await login(page, ADMIN);
    await page.goto('/admin');
    const menu = page.getByRole('navigation', { name: 'Administración' });
    const openCount = list.filter((incident) => incident.status === 'open').length;
    await expect(menu.getByRole('link', { name: `Incidencias ${openCount} abiertas` })).toBeVisible();
    await menu.getByRole('link', { name: new RegExp(`^Incidencias`) }).click();
    await expect(page).toHaveURL(/\/admin\/incidencias$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Incidencias' })).toBeVisible();

    const resolvedCount = list.length - openCount;
    await expect(page.getByText(`${openCount} ${openCount === 1 ? 'abierta' : 'abiertas'} y ${resolvedCount} ${resolvedCount === 1 ? 'resuelta' : 'resueltas'}`)).toBeVisible();

    const table = page.getByRole('table', { name: 'Incidencias' });
    await expect(table.locator('tbody tr')).toHaveCount(list.length);
    const row = table.locator('tbody tr').filter({ hasText: ITEM });
    await expect(row.locator('td[data-label="Propietario"]')).toHaveText('bruno');
    await expect(row.locator('td[data-label="Arrendatario"]')).toHaveText('ana');
    await expect(row.locator('td[data-label="Tipo"]')).toHaveText('Daño');
    await expect(row.locator('td[data-label="Fecha"]')).toHaveText(
      await formatDate(page, popcorn?.createdAt ?? ''),
    );
    await expect(row.locator('td[data-label="Estado"]')).toHaveText('Abierta');

    const states = await table.locator('tbody td[data-label="Estado"]').allInnerTexts();
    let seenResolved = false;
    for (const state of states) {
      if (state === 'Resuelta') seenResolved = true;
      if (seenResolved) expect(state).toBe('Resuelta');
    }
  });

  // Criterio 2 (real)
  test('el detalle real muestra descripción y fotos reales o su alternativa', async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, ADMIN);
    const summary = await findPopcorn(request, token);
    const detail = await incidentDetail(request, token, summary.id);
    expect(detail.description).toBe('La máquina ha vuelto con la tapa rota y no cierra.');
    expect(detail.resolution).toBeNull();
    expect(detail.photos.delivery.length).toBeGreaterThan(0);
    // Desde la US-09.03 la palomitas del seed también tiene confirmadas las fotos de la devolución.
    expect(detail.photos.return.length).toBeGreaterThan(0);

    await login(page, ADMIN);
    await openPopcorn(page, summary.id);
    const article = page.locator('article.admin-incident');
    await expect(article.getByRole('heading', { level: 2, name: ITEM })).toBeVisible();
    await expect(article.locator('p').filter({ hasText: /^Abierta · Daño · / })).toContainText(
      `Abierta · Daño · ${await formatDate(page, detail.createdAt)}`,
    );
    await expect(article.getByText('Propietario: bruno · Arrendatario: ana')).toBeVisible();
    await expect(article.locator('.admin-incident-text')).toContainText(detail.description);
    await expect(article.locator('.admin-incident-photos')).toContainText('Foto no disponible');
    await expect(article.locator('.admin-incident-photos')).toContainText(
      `Entrega · ${await formatDateTime(page, detail.photos.delivery[0].createdAt)}`,
    );
    await expect(article.locator('.admin-incident-photos')).toContainText(
      `Devolución · ${await formatDateTime(page, detail.photos.return[0].createdAt)}`,
    );
    await expect(article.getByText('Sin foto de la devolución.')).toHaveCount(0);

    const group = article.getByRole('group', { name: 'Decisión sobre la fianza' });
    await expect(
      group.getByRole('radio', { name: /Devolver la fianza al arrendatario/ }),
    ).toBeVisible();
    await expect(
      group.getByRole('radio', { name: /Dar la fianza al propietario/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Volver a Incidencias' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Incidencias' })).toBeVisible();
  });

  // Criterio 2 (simulado)
  test('las fotos se pueden mostrar con URLs simuladas', async ({ page, request }) => {
    const token = await apiToken(request, ADMIN);
    const summary = await findPopcorn(request, token);
    const detail = await incidentDetail(request, token, summary.id);
    const deliveryUrl = 'https://bucket.rentit.test/entrega.png';
    const returnUrl = 'https://bucket.rentit.test/devolucion.png';
    const now = new Date().toISOString();

    await page.route(`**/api/admin/incidencias/${summary.id}`, async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as IncidentDetail;
      body.photos.delivery = body.photos.delivery.map((photo) => ({ ...photo, url: deliveryUrl }));
      body.photos.return = [{ id: 'devolucion-e2e', url: returnUrl, createdAt: now }];
      await route.fulfill({
        response,
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    });
    await page.route('https://bucket.rentit.test/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'image/png',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: PNG_1PX,
      }),
    );

    await login(page, ADMIN);
    await openPopcorn(page, summary.id);
    const photos = page.locator('.admin-incident-photos');
    await expect(photos.getByRole('img', { name: 'Foto de la entrega' })).toHaveAttribute(
      'src',
      deliveryUrl,
    );
    await expect(photos.getByRole('img', { name: 'Foto de la devolución' })).toHaveAttribute(
      'src',
      returnUrl,
    );
    await expect(photos).toContainText(
      `Devolución · ${await formatDateTime(page, now)}`,
    );
    await expect(photos.getByText('Foto no disponible')).toHaveCount(0);
    await expect(photos.getByText('Sin foto de la devolución.')).toHaveCount(0);
  });

  // Criterio 5
  test('los errores de decisión y comentario se validan en pantalla y por API', async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, ADMIN);
    const summary = await findPopcorn(request, token);

    await login(page, ADMIN);
    await openPopcorn(page, summary.id);
    const article = page.locator('.admin-incident');
    await article.getByRole('button', { name: 'Resolver incidencia' }).click();
    await expect(article.getByRole('alert').filter({ hasText: 'Elige qué pasa con la fianza.' })).toBeVisible();
    await expect(article.getByRole('alert').filter({ hasText: 'Explica la decisión.' })).toBeVisible();
    await expect(article.getByRole('radio', { name: /Devolver la fianza al arrendatario/ })).toBeFocused();
    await expect(article.getByLabel('Comentario')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await article.getByRole('radio', { name: /Dar la fianza al propietario/ }).check();
    await article.getByLabel('Comentario').fill('   ');
    await article.getByRole('button', { name: 'Resolver incidencia' }).click();
    await expect(article.getByRole('alert')).toHaveText('Explica la decisión.');
    await expect(article.getByLabel('Comentario')).toHaveAttribute('aria-invalid', 'true');
    await expect(article.getByLabel('Comentario')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const missingDecision = await request.post(
      `${API_URL}/admin/incidencias/${summary.id}/resolver`,
      { headers: auth(token), data: { comment: 'Comentario válido' } },
    );
    expect(missingDecision.status()).toBe(400);
    expect(await missingDecision.json()).toEqual({
      error: 'Elige qué pasa con la fianza.',
      field: 'decision',
    });

    const missingComment = await request.post(
      `${API_URL}/admin/incidencias/${summary.id}/resolver`,
      { headers: auth(token), data: { decision: 'pay_owner', comment: '   ' } },
    );
    expect(missingComment.status()).toBe(400);
    expect(await missingComment.json()).toEqual({
      error: 'Explica la decisión.',
      field: 'comment',
    });

    const longComment = await request.post(
      `${API_URL}/admin/incidencias/${summary.id}/resolver`,
      { headers: auth(token), data: { decision: 'pay_owner', comment: 'a'.repeat(1001) } },
    );
    expect(longComment.status()).toBe(400);
    expect(await longComment.json()).toEqual({
      error: 'Explica la decisión.',
      field: 'comment',
    });

    const forbidden = await request.post(
      `${API_URL}/admin/incidencias/${summary.id}/resolver`,
      {
        headers: auth(await apiToken(request, BRUNO)),
        data: { decision: 'pay_owner', comment: 'No soy admin' },
      },
    );
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: 'Solo un admin puede ver y resolver las incidencias.',
    });
    expect((await incidentDetail(request, token, summary.id)).status).toBe('open');
  });

  // Error
  test('un fallo 502 mantiene abierta la incidencia y permite cancelar', async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, ADMIN);
    const summary = await findPopcorn(request, token);

    await page.route(`**/api/admin/incidencias/${summary.id}/resolver`, (route) =>
      route.fulfill({
        status: 502,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ error: DEPOSIT_FAILED }),
      }),
    );

    await login(page, ADMIN);
    await openPopcorn(page, summary.id);
    const article = page.locator('.admin-incident');
    await article.getByRole('radio', { name: /Dar la fianza al propietario/ }).check();
    await article.getByLabel('Comentario').fill('La pasarela debe fallar en este test');
    await article.getByRole('button', { name: 'Resolver incidencia' }).click();

    const dialog = page.getByRole('dialog', { name: '¿Resolver la incidencia?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      'Máquina de palomitas · Daño. La fianza se cobrará y pasará al propietario.',
    );
    await expect(dialog).toContainText('Las dos personas recibirán la decisión y tu comentario.');
    await expect(dialog).toContainText('Decisión: Dar la fianza al propietario');
    await expect(dialog).toContainText('Comentario: La pasarela debe fallar en este test');
    await dialog.getByRole('button', { name: 'Resolver incidencia' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(DEPOSIT_FAILED);
    await expect(dialog.getByRole('button', { name: 'Resolver incidencia' })).toBeEnabled();

    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(article.locator('p').filter({ hasText: /^Abierta · Daño · / })).toContainText(
      'Abierta · Daño',
    );
    expect((await incidentDetail(request, token, summary.id)).status).toBe('open');
  });

  // Criterios 3 y 4. Cambia la BD: en local, `npm run db:seed` antes de repetirlo.
  test.describe('cambia la BD', () => {
    test.describe.configure({ retries: 0 });
    test('resuelve con pay_owner y crea los dos avisos', async ({
      browser,
      page,
      request,
    }) => {
      const anaToken = await apiToken(request, ANA);
      const brunoToken = await apiToken(request, BRUNO);
      const beforeAna = await notifications(request, anaToken);
      const beforeBruno = await notifications(request, brunoToken);
      const token = await apiToken(request, ADMIN);
      const summary = await findPopcorn(request, token);
      const comment = `Decisión e2e ${Date.now()}`;
      const brunoReservations = await request.get(`${API_URL}/usuarios/me/reservas`, {
        headers: auth(brunoToken),
      });
      expect(brunoReservations.status()).toBe(200);
      const brunoBody = (await brunoReservations.json()) as {
        received: { id: string; item: { title: string }; depositStatus: string | null }[];
      };
      const popcornReservation = brunoBody.received.find(
        (candidate) => candidate.item.title === ITEM,
      );
      expect(popcornReservation).toBeTruthy();

      await login(page, ADMIN);
      await openPopcorn(page, summary.id);
      const article = page.locator('.admin-incident');
      await article.getByRole('radio', { name: /Dar la fianza al propietario/ }).check();
      await article.getByLabel('Comentario').fill(comment);
      await article.getByRole('button', { name: 'Resolver incidencia' }).click();

      const dialog = page.getByRole('dialog', { name: '¿Resolver la incidencia?' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(
        'Máquina de palomitas · Daño. La fianza se cobrará y pasará al propietario.',
      );
      await expect(dialog).toContainText('Las dos personas recibirán la decisión y tu comentario.');
      await expect(dialog).toContainText('Decisión: Dar la fianza al propietario');
      await expect(dialog).toContainText(`Comentario: ${comment}`);
      await dialog.getByRole('button', { name: 'Resolver incidencia' }).click();

      await expect(dialog).toHaveCount(0);
      await expect(article.getByText('Incidencia resuelta.', { exact: true })).toBeVisible();
      await expect(article.getByText('Resuelta · Daño', { exact: false })).toBeVisible();
      await expect(article).toContainText('Decisión: Dar la fianza al propietario');
      await expect(article).toContainText(`Comentario: ${comment}`);
      await expect(article.getByRole('button', { name: 'Resolver incidencia' })).toHaveCount(0);

      await page.getByRole('button', { name: 'Volver a Incidencias' }).click();
      const table = page.getByRole('table', { name: 'Incidencias' });
      await expect(table.locator('tbody tr').filter({ hasText: ITEM }).locator('td[data-label="Estado"]')).toHaveText('Resuelta');
      const states = await table.locator('tbody td[data-label="Estado"]').allInnerTexts();
      const firstResolved = states.indexOf('Resuelta');
      for (let index = 0; index < firstResolved; index += 1) {
        expect(states[index]).toBe('Abierta');
      }

      const detail = await incidentDetail(request, token, summary.id);
      expect(detail.status).toBe('resolved');
      expect(detail.resolution).toMatchObject({ decision: 'pay_owner', comment });

      const reservations = await request.get(`${API_URL}/usuarios/me/reservas`, {
        headers: auth(brunoToken),
      });
      expect(reservations.status()).toBe(200);
      const body = (await reservations.json()) as {
        received: { item: { title: string }; depositStatus: string | null }[];
      };
      const reservation = body.received.find((candidate) => candidate.item.title === ITEM);
      expect(reservation?.depositStatus).toBe('charged');

      const again = await request.post(`${API_URL}/admin/incidencias/${summary.id}/resolver`, {
        headers: auth(token),
        data: { decision: 'pay_owner', comment },
      });
      expect(again.status()).toBe(409);
      expect(await again.json()).toEqual({ error: ALREADY_RESOLVED });

      const afterAna = await notifications(request, anaToken);
      const afterBruno = await notifications(request, brunoToken);
      expect(afterAna.unreadCount).toBe(beforeAna.unreadCount + 1);
      expect(afterBruno.unreadCount).toBe(beforeBruno.unreadCount + 1);
      expect(afterAna.notifications[0]).toMatchObject({
        type: 'incident_resolved',
        reservationId: popcornReservation?.id,
        read: false,
      });
      expect(afterBruno.notifications[0]).toMatchObject({
        type: 'incident_resolved',
        reservationId: popcornReservation?.id,
        read: false,
      });
      expect(afterAna.notifications[0].message).toBe(
        `Incidencia de Máquina de palomitas resuelta: la fianza es para bruno. «${comment}»`,
      );
      expect(afterBruno.notifications[0].message).toBe(
        `Incidencia de Máquina de palomitas resuelta: la fianza es para ti. «${comment}»`,
      );

      const anaContext = await browser.newContext();
      const anaPage = await anaContext.newPage();
      await login(anaPage, ANA);
      await expect(anaPage.getByRole('button', {
        name: `Notificaciones, ${afterAna.unreadCount} sin leer`,
      })).toBeVisible();
      await anaPage
        .getByRole('button', { name: `Notificaciones, ${afterAna.unreadCount} sin leer` })
        .click();
      const panel = anaPage.getByRole('region', { name: 'Notificaciones' });
      await expect(panel).toBeVisible();
      await expect(
        panel
          .getByRole('list', { name: 'Nuevas', exact: true })
          .getByRole('listitem')
          .first(),
      ).toContainText(
        `Incidencia de Máquina de palomitas resuelta: la fianza es para bruno. «${comment}»`,
      );
      await anaContext.close();
    });
  });
});
