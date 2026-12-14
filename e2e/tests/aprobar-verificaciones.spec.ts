/**
 * US-11.06 Aprobar o rechazar verificaciones de identidad desde el panel (issue #586) · tests e2e
 * de la tarea #769.
 * Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
 *
 * Datos (backend/prisma/demoSeed.ts): el seed deja pendientes a irene (la de la demo en directo,
 * que ningún test resuelve) y a lucia, marcos y sofia, que consumen estos tests y ningún otro spec:
 * lucia se aprueba (CP-AVE-04), marcos se rechaza (CP-AVE-05b) y sofia es la del 409 (CP-AVE-06b).
 * Su clave de documento es fija y no tiene foto subida, así que aprobar y rechazar no necesitan S3
 * y sin S3 el detalle dice «Foto no disponible». Esos tres tests cambian la BD y no se pueden repetir:
 * en local, `npm run db:seed` antes de volver a ejecutarlos. El resto solo LEE del seed (la primera
 * pendiente, que es irene, y ana, ya verificada) y no resuelve nada.
 *
 * S3: solo hace falta para lo que sube o abre una foto real: volver a pedir la verificación tras el
 * rechazo (CP-AVE-05b, solo esa parte) y la URL firmada del documento (CP-AVE-09b, que se salta sin
 * S3 con el motivo escrito; usa una cuenta nueva). Se prueban en local con S3 (adobe/s3mock y las
 * variables S3_* de backend/.env.example). La foto, la lista vacía y el 409 de la web se simulan
 * con page.route.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const ANA = { email: 'ana@rentit.test', password: PASSWORD }; // usuaria verificada del seed
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD }; // rider
const NO_S3 =
  'Sin S3 no se puede subir la foto del documento: esta parte se comprueba en local con S3 (adobe/s3mock).';
const ADMIN_ONLY = 'Solo un admin puede revisar las verificaciones de identidad.';
const NOT_FOUND = 'No hemos encontrado esta petición.';
const ALREADY_RESOLVED = 'Esta petición ya está resuelta.';
const MISSING_REASON = 'Explica el motivo del rechazo.';
const APPROVED_NOTICE = 'Tu identidad está verificada';
const VERIFY_BUTTON = 'Verificar mi identidad';
const NO_PHOTO = 'Foto no disponible';
const REJECTION = 'La foto está borrosa y no se lee el nombre.';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
// PNG real de 1×1 px
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

type Credentials = { email: string; password: string };
type Account = Credentials & { username: string; token: string; id: string };
type Summary = { id: string; user: { id: string; username: string }; createdAt: string };
type Detail = Summary & {
  status: 'pending' | 'approved' | 'rejected';
  photo: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
};
type Notice = { type: string; message: string; link: string; read: boolean };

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

async function apiLogin(request: APIRequestContext, user: Credentials) {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  const { token, user: me } = await response.json();
  return { token: token as string, id: me.id as string };
}

// Cuenta nueva con datos únicos
async function newAccount(request: APIRequestContext): Promise<Account> {
  const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const credentials = {
    username: `ave_${unique}`,
    email: `ave${unique}@rentit.test`,
    password: PASSWORD,
  };
  const response = await request.post(`${API_URL}/auth/register`, { data: credentials });
  expect(response.status()).toBe(201);
  const { token, user } = await response.json();
  return { ...credentials, token, id: user.id };
}

async function adminList(request: APIRequestContext, token: string): Promise<Summary[]> {
  const response = await request.get(`${API_URL}/admin/verificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { verifications: Summary[] }).verifications;
}

async function adminDetail(request: APIRequestContext, token: string, id: string): Promise<Detail> {
  const response = await request.get(`${API_URL}/admin/verificaciones/${id}`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as Detail;
}

async function notices(request: APIRequestContext, token: string): Promise<Notice[]> {
  const response = await request.get(`${API_URL}/notificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { notifications: Notice[] }).notifications;
}

// ¿Hay almacenamiento? Sin S3 la API responde 503 al pedir la URL de subida.
let storage: Promise<boolean> | undefined;
function hasStorage(request: APIRequestContext): Promise<boolean> {
  storage ??= (async () => {
    const user = await newAccount(request);
    const response = await request.post(`${API_URL}/usuarios/me/verificacion/subida`, {
      headers: auth(user.token),
      data: { contentType: 'image/png', size: PNG_1PX.length },
    });
    return response.ok();
  })();
  return storage;
}

// Pide la verificación como lo hace la web (US-01.5): URL de subida, subida al bucket y confirmación
async function requestVerification(request: APIRequestContext, user: Account): Promise<void> {
  const upload = await request.post(`${API_URL}/usuarios/me/verificacion/subida`, {
    headers: auth(user.token),
    data: { contentType: 'image/png', size: PNG_1PX.length },
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  const { key, uploadUrl } = await upload.json();
  const put = await request.put(uploadUrl, {
    headers: { 'Content-Type': 'image/png' },
    data: PNG_1PX,
  });
  expect(put.status()).toBeLessThan(300);
  const confirmed = await request.post(`${API_URL}/usuarios/me/verificacion`, {
    headers: auth(user.token),
    data: { key },
  });
  expect(confirmed.ok(), await confirmed.text()).toBe(true);
}

// Usuario nuevo con la verificación pedida, más su id de petición para el admin
async function pendingUser(request: APIRequestContext, adminToken: string) {
  const user = await newAccount(request);
  await requestVerification(request, user);
  const found = (await adminList(request, adminToken)).find((item) => item.user.id === user.id);
  expect(found, 'la petición nueva sale en la lista del admin').toBeDefined();
  return { user, verificationId: found!.id };
}

// Una de las pendientes del seed (lucia, marcos o sofia), con su sesión, y el id de su petición
async function seedPending(request: APIRequestContext, adminToken: string, username: string) {
  const login = await apiLogin(request, { email: `${username}@rentit.test`, password: PASSWORD });
  const user: Account = {
    username,
    email: `${username}@rentit.test`,
    password: PASSWORD,
    ...login,
  };
  const found = (await adminList(request, adminToken)).find((item) => item.user.id === user.id);
  expect(
    found,
    `${username} tiene una petición pendiente en el seed (npm run db:seed)`,
  ).toBeDefined();
  return { user, verificationId: found!.id };
}

async function publishItem(request: APIRequestContext, token: string, title: string) {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(token),
    data: {
      title,
      description: 'Objeto de prueba para el e2e de verificaciones.',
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

async function openVerifications(page: Page) {
  await page.getByRole('link', { name: /^Verificaciones/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Verificaciones de identidad' }),
  ).toBeVisible();
}

function reviewButton(page: Page, username: string) {
  return page.getByRole('button', { name: `Revisar la verificación de ${username}` });
}

// El número que sale junto a «Verificaciones» en el menú (0 si no hay)
async function menuCount(page: Page): Promise<number> {
  const link = page.getByRole('link', { name: /^Verificaciones/ });
  const digits = (await link.innerText()).replace(/\D+/g, '');
  return digits === '' ? 0 : Number(digits);
}

test.describe('US-11.06 Aprobar o rechazar verificaciones de identidad desde el panel', () => {
  // Aprobar, rechazar y el 409 resuelven las pendientes de lucia, marcos y sofia del seed: un
  // reintento las encontraría ya resueltas. Sin reintentos; en local, `npm run db:seed` antes de repetirlo.
  test.describe.configure({ retries: 0 });

  // CP-AVE-01: el menú cuenta las pendientes y solo el admin entra
  test('el admin ve «Verificaciones» con el número de pendientes; ana, dani y sin sesión, no', async ({
    page,
    request,
    browser,
    baseURL,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const pending = await adminList(request, admin.token);

    await login(page, ADMIN);
    const link = page.getByRole('link', { name: /^Verificaciones/ });
    await expect(link).toBeVisible();
    if (pending.length > 0) {
      await expect(link).toContainText(`${pending.length}`);
      expect(await menuCount(page)).toBe(pending.length);
    }

    // Sin sesión: 401 en las cuatro rutas, sin datos
    const anonymous = [
      await request.get(`${API_URL}/admin/verificaciones`),
      await request.get(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}`),
      await request.post(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}/aprobar`),
      await request.post(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}/rechazar`, {
        data: { reason: 'x' },
      }),
    ];
    for (const response of anonymous) {
      expect(response.status()).toBe(401);
      expect(await response.json()).not.toHaveProperty('verifications');
    }

    // Una cuenta de usuario y un rider: 403 en la API (aunque la petición no exista) y la web los saca
    for (const account of [ANA, DANI]) {
      const { token } = await apiLogin(request, account);
      const forbidden = [
        await request.get(`${API_URL}/admin/verificaciones`, { headers: auth(token) }),
        await request.get(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}`, {
          headers: auth(token),
        }),
        await request.post(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}/aprobar`, {
          headers: auth(token),
        }),
        await request.post(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}/rechazar`, {
          headers: auth(token),
          data: { reason: 'x' },
        }),
      ];
      for (const response of forbidden) {
        expect(response.status()).toBe(403);
        const body = await response.json();
        expect(body.error).toBe(ADMIN_ONLY);
      }

      const context = await browser.newContext({ baseURL });
      const other = await context.newPage();
      await login(other, account);
      await other.goto('/admin/verificaciones');
      await expect(other).not.toHaveURL(/\/admin/);
      await expect(other.getByRole('heading', { name: 'Verificaciones de identidad' })).toHaveCount(
        0,
      );
      await context.close();
    }
  });

  // CP-AVE-02: la lista va de la más antigua a la más nueva y se abre el detalle
  test('la lista sale de la más antigua a la más nueva y «Revisar» abre el detalle', async ({
    page,
    request,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const pending = await adminList(request, admin.token);
    expect(pending.length).toBeGreaterThan(0); // el seed deja a irene pendiente
    const times = pending.map((item) => new Date(item.createdAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));

    await login(page, ADMIN);
    await openVerifications(page);
    const rows = page.getByRole('table', { name: 'Verificaciones pendientes' }).locator('tbody tr');
    await expect(rows).toHaveCount(pending.length);
    await expect(rows.locator('td strong')).toHaveText(pending.map((item) => item.user.username));

    const first = pending[0];
    await reviewButton(page, first.user.username).click();
    await expect(
      page.getByRole('heading', { level: 2, name: `Verificación de ${first.user.username}` }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver perfil' })).toHaveAttribute(
      'href',
      `/usuarios/${first.user.id}`,
    );
    await expect(page.getByRole('button', { name: 'Aprobar', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rechazar', exact: true })).toBeVisible();
    // La del seed tiene una clave de ejemplo sin fichero: sin S3 no hay URL y con S3 la imagen no carga
    await expect(page.getByText(NO_PHOTO)).toBeVisible();

    await page.getByRole('button', { name: 'Volver a Verificaciones' }).click();
    await expect(rows).toHaveCount(pending.length);
  });

  // CP-AVE-03: la foto del documento, simulada (sin S3 no hay URL firmada)
  test('el detalle enseña la foto del documento con su texto alternativo', async ({
    page,
    request,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const [first] = await adminList(request, admin.token);
    await page.route('https://bucket.rentit.test/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX }),
    );
    await page.route(`**/api/admin/verificaciones/${first.id}`, async (route) => {
      const response = await route.fetch();
      const detail = (await response.json()) as Detail;
      await route.fulfill({
        response,
        json: { ...detail, photo: 'https://bucket.rentit.test/documento.png' },
      });
    });

    await login(page, ADMIN);
    await openVerifications(page);
    await reviewButton(page, first.user.username).click();

    const photo = page.getByRole('img', {
      name: `Documento de identidad de ${first.user.username}`,
    });
    await expect(photo).toBeVisible();
    await expect
      .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await expect(page.getByText(NO_PHOTO)).toHaveCount(0);
  });

  // CP-AVE-04: aprobar
  test('aprobar: avisa, sale de la lista, baja el contador y el usuario queda verificado', async ({
    page,
    request,
    browser,
    baseURL,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const { user, verificationId } = await seedPending(request, admin.token, 'lucia');
    const itemId = await publishItem(request, user.token, `Objeto verificado ${user.username}`);
    const before = (await adminList(request, admin.token)).length;

    await login(page, ADMIN);
    await openVerifications(page);
    expect(await menuCount(page)).toBe(before);
    await reviewButton(page, user.username).click();
    // La del seed no tiene foto subida: sin foto firmada (o sin que cargue) sale «Foto no disponible»
    await expect(page.getByText(NO_PHOTO)).toBeVisible();
    await page.getByRole('button', { name: 'Aprobar', exact: true }).click();

    await expect(page.getByRole('status')).toHaveText(`Has verificado a ${user.username}.`);
    await expect(reviewButton(page, user.username)).toHaveCount(0);
    expect(await menuCount(page)).toBe(before - 1);
    expect((await adminList(request, admin.token)).map((item) => item.id)).not.toContain(
      verificationId,
    );
    const detail = await adminDetail(request, admin.token, verificationId);
    expect(detail.status).toBe('approved');
    expect(detail.photo).toBeNull();

    // El usuario: «Verificado» en su perfil y en «Publicado por» de su objeto, y el aviso en la campana
    const context = await browser.newContext({ baseURL });
    const mine = await context.newPage();
    await login(mine, user);
    await mine.goto('/perfil');
    await expect(mine.getByText('Tu perfil · así lo ven los demás')).toBeVisible();
    await expect(mine.getByText('Verificado', { exact: true }).first()).toBeVisible();
    await expect(mine.getByRole('button', { name: VERIFY_BUTTON })).toHaveCount(0);
    await mine.goto(`/objetos/${itemId}`);
    await expect(mine.getByText(`Publicado por ${user.username}`)).toContainText('Verificado');

    const received = (await notices(request, user.token)).find(
      (notice) => notice.type === 'verification_approved',
    );
    expect(received?.message).toBe(APPROVED_NOTICE);
    expect(received?.link).toBe('/perfil');
    await mine.getByRole('button', { name: /^Notificaciones/ }).click();
    const panel = mine.getByRole('region', { name: 'Notificaciones' });
    await expect(panel.getByText(APPROVED_NOTICE)).toBeVisible();
    await context.close();

    // Se retira el objeto de prueba de lucia
    const retired = await request.post(`${API_URL}/admin/objetos/${itemId}/retirar`, {
      headers: auth(admin.token),
      data: { reason: 'other', details: 'Limpieza del e2e de verificaciones.' },
    });
    expect(retired.ok()).toBe(true);
  });

  // CP-AVE-05a: rechazar sin motivo (no resuelve nada: sirve cualquier pendiente)
  test('rechazar sin motivo dice «Explica el motivo del rechazo.» y no llama a la API', async ({
    page,
    request,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const [first] = await adminList(request, admin.token);
    const posts: string[] = [];
    page.on('request', (sent) => {
      if (sent.method() === 'POST' && sent.url().includes('/admin/verificaciones')) {
        posts.push(sent.url());
      }
    });

    await login(page, ADMIN);
    await openVerifications(page);
    await reviewButton(page, first.user.username).click();
    await page.getByRole('button', { name: 'Rechazar', exact: true }).click();
    await page.getByLabel('Motivo del rechazo').fill('   ');
    await page.getByRole('button', { name: 'Rechazar verificación' }).click();

    await expect(page.getByRole('alert').filter({ hasText: MISSING_REASON })).toBeVisible();
    await expect(page.getByLabel('Motivo del rechazo')).toBeFocused();
    expect(posts).toEqual([]);
    // Sigue pendiente
    expect((await adminList(request, admin.token)).map((item) => item.id)).toContain(first.id);
  });

  // CP-AVE-05b: rechazar con motivo y volver a pedirla
  test('rechazar con motivo: el usuario ve el aviso y el motivo y puede volver a pedirla', async ({
    page,
    request,
    browser,
    baseURL,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const { user, verificationId } = await seedPending(request, admin.token, 'marcos');
    const before = (await adminList(request, admin.token)).length;

    await login(page, ADMIN);
    await openVerifications(page);
    await reviewButton(page, user.username).click();
    await page.getByRole('button', { name: 'Rechazar', exact: true }).click();
    await page.getByLabel('Motivo del rechazo').fill(REJECTION);
    await page.getByRole('button', { name: 'Rechazar verificación' }).click();

    await expect(page.getByRole('status')).toHaveText(
      `Has rechazado la verificación de ${user.username}.`,
    );
    await expect(reviewButton(page, user.username)).toHaveCount(0);
    expect(await menuCount(page)).toBe(before - 1);
    const detail = await adminDetail(request, admin.token, verificationId);
    expect(detail.status).toBe('rejected');
    expect(detail.rejectionReason).toBe(REJECTION);
    expect(detail.photo).toBeNull();

    // Su perfil enseña el rechazo con el motivo y el botón para volver a pedirla; no está verificado
    const context = await browser.newContext({ baseURL });
    const mine = await context.newPage();
    await login(mine, user);
    await mine.goto('/perfil');
    await expect(
      mine.getByText(`No hemos podido verificar tu identidad: ${REJECTION}`),
    ).toBeVisible();
    await expect(mine.getByRole('button', { name: VERIFY_BUTTON })).toBeVisible();
    await expect(mine.getByText('Verificado', { exact: true })).toHaveCount(0);

    const received = (await notices(request, user.token)).find(
      (notice) => notice.type === 'verification_rejected',
    );
    expect(received?.message).toBe(`No hemos podido verificar tu identidad: ${REJECTION}`);
    expect(received?.link).toBe('/perfil');
    await mine.getByRole('button', { name: /^Notificaciones/ }).click();
    await expect(
      mine
        .getByRole('region', { name: 'Notificaciones' })
        .getByText(`No hemos podido verificar tu identidad: ${REJECTION}`),
    ).toBeVisible();
    await context.close();

    // Puede volver a pedirla. Pedirla sube una foto: sin S3 solo se comprueba que la web se lo ofrece
    if (!(await hasStorage(request))) {
      test.info().annotations.push({ type: 'sin S3', description: NO_S3 });
      return;
    }
    await requestVerification(request, user);
    const again = (await adminList(request, admin.token)).find((item) => item.user.id === user.id);
    expect(again).toBeDefined();
    expect(again!.id).not.toBe(verificationId);
    // Se deja resuelta para que no quede una pendiente de marcos
    const closed = await request.post(`${API_URL}/admin/verificaciones/${again!.id}/rechazar`, {
      headers: auth(admin.token),
      data: { reason: 'Cierre del test.' },
    });
    expect(closed.status()).toBe(200);
  });

  // CP-AVE-05c: la API valida el motivo
  test('la API rechaza un motivo vacío, en blanco o de más de 500 caracteres con 400', async ({
    request,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const [first] = await adminList(request, admin.token);
    const url = `${API_URL}/admin/verificaciones/${first.id}/rechazar`;

    for (const body of [{}, { reason: '' }, { reason: '   ' }, { reason: 42 }]) {
      const response = await request.post(url, { headers: auth(admin.token), data: body });
      expect(response.status()).toBe(400);
      const error = await response.json();
      expect(error.field).toBe('reason');
      expect(error.error).toBe(MISSING_REASON);
    }
    const long = await request.post(url, {
      headers: auth(admin.token),
      data: { reason: 'x'.repeat(501) },
    });
    expect(long.status()).toBe(400);
    expect((await long.json()).field).toBe('reason');

    // Nada se ha resuelto
    expect((await adminDetail(request, admin.token, first.id)).status).toBe('pending');
  });

  // CP-AVE-06a: 409 simulado en la web (otro admin la resolvió antes)
  test('si otro admin ya la resolvió, la web avisa «Esta petición ya está resuelta.»', async ({
    page,
    request,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const [first] = await adminList(request, admin.token);
    await page.route(`**/api/admin/verificaciones/${first.id}/aprobar`, (route) =>
      route.fulfill({ status: 409, json: { error: ALREADY_RESOLVED } }),
    );

    await login(page, ADMIN);
    await openVerifications(page);
    await reviewButton(page, first.user.username).click();
    await page.getByRole('button', { name: 'Aprobar', exact: true }).click();

    // Vuelve a la lista con el aviso, sin quitar nada por su cuenta
    await expect(page.getByRole('alert').filter({ hasText: ALREADY_RESOLVED })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Verificaciones de identidad' }),
    ).toBeVisible();
    expect((await adminDetail(request, admin.token, first.id)).status).toBe('pending');
  });

  // CP-AVE-06b: 409 real
  test('resolver dos veces la misma petición da 409 y no avisa otra vez al usuario', async ({
    page,
    request,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const { user, verificationId } = await seedPending(request, admin.token, 'sofia');

    // El admin tiene la petición abierta en la web mientras otro la resuelve por la API
    await login(page, ADMIN);
    await openVerifications(page);
    await reviewButton(page, user.username).click();
    await expect(
      page.getByRole('heading', { name: `Verificación de ${user.username}` }),
    ).toBeVisible();
    const first = await request.post(`${API_URL}/admin/verificaciones/${verificationId}/aprobar`, {
      headers: auth(admin.token),
    });
    expect(first.status()).toBe(200);

    await page.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: ALREADY_RESOLVED })).toBeVisible();
    await expect(reviewButton(page, user.username)).toHaveCount(0);

    for (const response of [
      await request.post(`${API_URL}/admin/verificaciones/${verificationId}/aprobar`, {
        headers: auth(admin.token),
      }),
      await request.post(`${API_URL}/admin/verificaciones/${verificationId}/rechazar`, {
        headers: auth(admin.token),
        data: { reason: 'Tarde.' },
      }),
    ]) {
      expect(response.status()).toBe(409);
      const error = await response.json();
      expect(error.error).toBe(ALREADY_RESOLVED);
    }
    // El usuario sigue verificado y solo recibió un aviso
    const received = (await notices(request, user.token)).filter((notice) =>
      ['verification_approved', 'verification_rejected'].includes(notice.type),
    );
    expect(received.map((notice) => notice.type)).toEqual(['verification_approved']);
  });

  // CP-AVE-07: lista vacía (simulada)
  test('sin pendientes sale «No hay verificaciones pendientes.» y el menú no cuenta nada', async ({
    page,
  }) => {
    await page.route('**/api/admin/verificaciones', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { verifications: [] } })
        : route.continue(),
    );

    await login(page, ADMIN);
    await openVerifications(page);
    await expect(page.getByText('No hay verificaciones pendientes.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Revisar la verificación de/ })).toHaveCount(0);
    expect(await menuCount(page)).toBe(0);
  });

  // CP-AVE-08: errores de la API que no cambian nada
  test('una petición que no existe da 404 y una id mal formada también', async ({ request }) => {
    const admin = await apiLogin(request, ADMIN);
    const calls = [
      request.get(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}`, { headers: auth(admin.token) }),
      request.get(`${API_URL}/admin/verificaciones/no-es-un-id`, { headers: auth(admin.token) }),
      request.post(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}/aprobar`, {
        headers: auth(admin.token),
      }),
      request.post(`${API_URL}/admin/verificaciones/${UNKNOWN_ID}/rechazar`, {
        headers: auth(admin.token),
        data: { reason: 'Motivo' },
      }),
    ];
    for (const response of await Promise.all(calls)) {
      expect(response.status()).toBe(404);
      const error = await response.json();
      expect(error.error).toBe(NOT_FOUND);
    }
  });

  // CP-AVE-09a: el documento solo lo ve el admin
  test('el documento solo lo ve el admin: ningún perfil ni la API de un usuario lleva URL ni clave', async ({
    request,
  }) => {
    const admin = await apiLogin(request, ADMIN);
    const [first] = await adminList(request, admin.token);
    const bruno = await apiLogin(request, BRUNO);

    // Bruno no puede abrir la petición de otra persona
    const forbidden = await request.get(`${API_URL}/admin/verificaciones/${first.id}`, {
      headers: auth(bruno.token),
    });
    expect(forbidden.status()).toBe(403);
    expect(await forbidden.json()).not.toHaveProperty('photo');

    // El perfil de quien la pidió, visto por otro usuario, sin sesión y por él mismo no lleva la clave
    // del documento, ni su carpeta, ni ninguna URL de foto del documento
    const requesterProfile = await request.get(`${API_URL}/usuarios/${first.user.id}`, {
      headers: auth(bruno.token),
    });
    expect(requesterProfile.status()).toBe(200);
    for (const text of [
      await requesterProfile.text(),
      await (await request.get(`${API_URL}/usuarios/${first.user.id}`)).text(),
      await (await request.get(`${API_URL}/usuarios/me`, { headers: auth(bruno.token) })).text(),
    ]) {
      expect(text).not.toMatch(/verificaciones\//);
      expect(text).not.toMatch(/documentKey|documento-ejemplo/);
    }
  });

  // CP-AVE-09b: con una petición real, la URL del documento solo sale en el detalle del admin
  test('con una petición real, el documento solo sale en el detalle del admin', async ({
    request,
  }) => {
    test.skip(!(await hasStorage(request)), NO_S3);
    const admin = await apiLogin(request, ADMIN);
    const { user, verificationId } = await pendingUser(request, admin.token);
    const bruno = await apiLogin(request, BRUNO);

    const detail = await adminDetail(request, admin.token, verificationId);
    expect(detail.photo).toMatch(/^http/);
    const photo = await request.get(detail.photo!);
    expect(photo.status()).toBe(200);

    const key = new URL(detail.photo!).pathname.replace(/^\/[^/]+\//, '');
    for (const text of [
      await (
        await request.get(`${API_URL}/usuarios/${user.id}`, { headers: auth(bruno.token) })
      ).text(),
      await (await request.get(`${API_URL}/usuarios/me`, { headers: auth(user.token) })).text(),
      await (
        await request.get(`${API_URL}/admin/verificaciones`, { headers: auth(admin.token) })
      ).text(),
    ]) {
      expect(text).not.toContain(key);
      expect(text).not.toContain(detail.photo!);
      expect(text).not.toMatch(/verificaciones\/[0-9a-f-]{36}\//);
    }

    // Se limpia: la resuelve y la foto desaparece del bucket
    const closed = await request.post(
      `${API_URL}/admin/verificaciones/${verificationId}/rechazar`,
      {
        headers: auth(admin.token),
        data: { reason: 'Cierre del test.' },
      },
    );
    expect(closed.status()).toBe(200);
    expect((await closed.json()).photo).toBeNull();
    expect((await request.get(detail.photo!)).status()).toBe(404);
  });

  // CP-AVE-10: ana, verificada en el seed
  test('ana, verificada en el seed, sale «Verificado» en su perfil y en la ficha del taladro', async ({
    page,
    request,
  }) => {
    const ana = await apiLogin(request, ANA);
    const profile = await request.get(`${API_URL}/usuarios/${ana.id}`);
    expect((await profile.json()).verified).toBe(true);

    await page.goto(`/usuarios/${ana.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'ana' })).toBeVisible();
    await expect(page.getByText('Verificado', { exact: true })).toBeVisible();

    await page.goto('/buscar?q=taladro');
    await page
      .getByRole('link', { name: /Taladro percutor Bosch/ })
      .first()
      .click();
    await expect(page.getByText('Publicado por ana')).toContainText('Verificado');
  });
});
