/**
 * US-01.5 Pedir la verificación de identidad (issue #49) · tests e2e de la tarea S3-T98 (#766)
 * Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
 *
 * Datos del seed (backend/prisma/demoSeed.ts): irene tiene una petición pendiente y pablo una
 * rechazada («La foto está borrosa y no se lee el nombre.»); ana, bruno y dani (rider) no han pedido
 * nada. Ningún e2e resuelve las de irene y pablo. Las cuentas que piden la verificación son nuevas
 * (POST /auth/register), así que el seed no cambia y el spec se puede repetir.
 * Sin S3 en el CI, el envío correcto simula los tres pasos de la subida (como CP-PER-09); todo lo
 * demás (pendiente, rechazada, 409, 400, permisos) va contra la API real.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD }; // rider
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const IRENE = { email: 'irene@rentit.test', password: PASSWORD }; // pendiente
const PABLO = { email: 'pablo@rentit.test', password: PASSWORD }; // rechazada
const VERIFY_BUTTON = 'Verificar mi identidad';
const PENDING_BADGE = 'Verificación pendiente';
const MISSING_PHOTO = 'Sube una foto de tu documento.';
const TYPE_ERROR = 'Solo se pueden subir fotos JPG, PNG o WebP.';
const SENT = 'Hemos enviado tu petición de verificación.';
const ALREADY_PENDING = 'Ya has pedido la verificación: la estamos revisando.';
const NOT_ALLOWED = 'Esta cuenta no puede pedir la verificación de identidad.';
const REJECTED =
  'No hemos podido verificar tu identidad: La foto está borrosa y no se lee el nombre.';
// PNG real de 1×1 px: el navegador la vuelve a dibujar antes de subirla.
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

type Credentials = { email: string; password: string };

async function login(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

async function apiLogin(request: APIRequestContext, user: Credentials) {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  const { token, user: me } = await response.json();
  return { token: token as string, id: me.id as string };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Cuenta nueva con datos únicos: nunca pide nada hasta que el test lo hace
async function newAccount(request: APIRequestContext) {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = { username: `verif_${id}`, email: `verif${id}@rentit.test`, password: PASSWORD };
  const response = await request.post(`${API_URL}/auth/register`, { data: user });
  expect(response.status()).toBe(201);
  return user;
}

async function openMyProfile(page: Page) {
  await page.getByRole('link', { name: 'Mi perfil' }).click();
  await expect(page.getByText('Tu perfil · así lo ven los demás')).toBeVisible();
}

async function openVerifyDialog(page: Page) {
  await page.getByRole('button', { name: VERIFY_BUTTON }).click();
  const dialog = page.getByRole('dialog', { name: VERIFY_BUTTON });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('US-01.5 Pedir la verificación de identidad', () => {
  // CP-PVE-01: el botón solo sale en el perfil propio de una cuenta de usuario
  test('una cuenta nueva ve «Verificar mi identidad»; en el perfil de otra persona y como rider, no', async ({
    page,
    request,
    browser,
    baseURL,
  }) => {
    const user = await newAccount(request);
    const ana = await apiLogin(request, ANA);
    await login(page, user);
    await openMyProfile(page);
    await expect(page.getByRole('button', { name: VERIFY_BUTTON })).toBeVisible();
    await expect(page.getByText(PENDING_BADGE)).toHaveCount(0);

    // El perfil de ana, con la sesión de la cuenta nueva
    await page.goto(`/usuarios/${ana.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'ana' })).toBeVisible();
    await expect(page.getByRole('button', { name: VERIFY_BUTTON })).toHaveCount(0);
    await expect(page.getByText(PENDING_BADGE)).toHaveCount(0);

    // Un rider y un admin tampoco la pueden pedir
    for (const account of [DANI, ADMIN]) {
      const context = await browser.newContext({ baseURL });
      const other = await context.newPage();
      await other.goto('/login');
      await other.getByLabel('Correo electrónico').fill(account.email);
      await other.getByLabel('Contraseña', { exact: true }).fill(account.password);
      await other.getByRole('button', { name: 'Iniciar sesión' }).click();
      await expect(other).not.toHaveURL(/\/login/);
      await other.goto('/perfil');
      await expect(other.getByText('Tu perfil · así lo ven los demás')).toBeVisible();
      await expect(other.getByRole('button', { name: 'Editar perfil' })).toBeVisible();
      await expect(other.getByRole('button', { name: VERIFY_BUTTON })).toHaveCount(0);
      await context.close();
    }
  });

  // CP-PVE-02: sin foto no se llama a la API
  test('enviar sin foto dice «Sube una foto de tu documento.» y no hace ninguna petición', async ({
    page,
    request,
  }) => {
    const user = await newAccount(request);
    await login(page, user);
    await openMyProfile(page);
    const verificationRequests: string[] = [];
    page.on('request', (sent) => {
      if (sent.url().includes('/usuarios/me/verificacion')) verificationRequests.push(sent.url());
    });

    const dialog = await openVerifyDialog(page);
    await dialog.getByRole('button', { name: 'Enviar' }).click();

    await expect(dialog.getByRole('alert')).toHaveText(MISSING_PHOTO);
    expect(verificationRequests).toEqual([]);
  });

  // CP-PVE-03: foto que no es JPG, PNG o WebP, o de más de 5 MB
  test('un GIF o una foto de más de 5 MB dan error', async ({ page, request }) => {
    const user = await newAccount(request);
    await login(page, user);
    await openMyProfile(page);
    const verificationRequests: string[] = [];
    page.on('request', (sent) => {
      if (sent.url().includes('/usuarios/me/verificacion')) verificationRequests.push(sent.url());
    });

    const dialog = await openVerifyDialog(page);
    await dialog.getByLabel('Subir una foto').setInputFiles({
      name: 'documento.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a'),
    });
    await expect(dialog.getByRole('alert')).toHaveText(TYPE_ERROR);
    expect(verificationRequests).toEqual([]);

    // Por la API: GIF y 6 MB dan 400 con el campo y el mensaje
    const { token } = await apiLogin(request, user);
    const gif = await request.post(`${API_URL}/usuarios/me/verificacion/subida`, {
      headers: auth(token),
      data: { contentType: 'image/gif', size: 1024 },
    });
    expect(gif.status()).toBe(400);
    expect(await gif.json()).toEqual({ error: TYPE_ERROR, field: 'contentType' });

    const tooBig = await request.post(`${API_URL}/usuarios/me/verificacion/subida`, {
      headers: auth(token),
      data: { contentType: 'image/png', size: 6 * 1024 * 1024 },
    });
    expect(tooBig.status()).toBe(400);
    expect(await tooBig.json()).toEqual({
      error: 'La foto no puede ocupar más de 5 MB.',
      field: 'size',
    });

    // Y la confirmación sin clave, o con la de otra carpeta, también
    const noKey = await request.post(`${API_URL}/usuarios/me/verificacion`, {
      headers: auth(token),
      data: {},
    });
    expect(noKey.status()).toBe(400);
    expect(await noKey.json()).toEqual({ error: MISSING_PHOTO, field: 'key' });
    const foreignKey = await request.post(`${API_URL}/usuarios/me/verificacion`, {
      headers: auth(token),
      data: { key: 'usuarios/otro/foto.png' },
    });
    expect(foreignKey.status()).toBe(400);
    expect(await foreignKey.json()).toEqual({
      error: 'La clave de la foto no es válida.',
      field: 'key',
    });
  });

  // CP-PVE-04: envío correcto, con el almacenamiento simulado (sin S3 en el CI)
  test('al enviar la foto el perfil dice «Verificación pendiente» y ya no ofrece el botón', async ({
    page,
    request,
  }) => {
    const user = await newAccount(request);
    const { token, id } = await apiLogin(request, user);
    const profile = await (
      await request.get(`${API_URL}/usuarios/${id}`, { headers: auth(token) })
    ).json();
    expect(profile.verification).toBeNull();
    const cors = { 'Access-Control-Allow-Origin': '*' };
    const steps: string[] = [];

    // Los tres pasos de la subida: pedir la URL, subir al bucket y confirmar
    await page.route('**/api/usuarios/me/verificacion/subida', (route) => {
      steps.push('subida');
      return route.fulfill({
        status: 201,
        headers: cors,
        json: {
          key: `verificaciones/${id}/documento.webp`,
          uploadUrl: 'https://bucket.rentit.test/verificacion',
          expiresIn: 300,
        },
      });
    });
    await page.route('https://bucket.rentit.test/**', (route) => {
      steps.push('bucket');
      return route.fulfill({ status: 200, headers: cors });
    });
    await page.route('**/api/usuarios/me/verificacion', (route) => {
      steps.push('confirmar');
      return route.fulfill({
        status: 201,
        headers: cors,
        json: {
          ...profile,
          verification: {
            status: 'pending',
            rejectionReason: null,
            requestedAt: new Date().toISOString(),
          },
        },
      });
    });

    await login(page, user);
    await openMyProfile(page);
    const dialog = await openVerifyDialog(page);
    await dialog.getByLabel('Subir una foto').setInputFiles({
      name: 'documento.png',
      mimeType: 'image/png',
      buffer: PNG_1PX,
    });
    await expect(dialog.getByRole('button', { name: 'Cambiar la foto' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Enviar' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: SENT })).toBeVisible();
    await expect(page.getByText(PENDING_BADGE)).toBeVisible();
    await expect(page.getByRole('button', { name: VERIFY_BUTTON })).toHaveCount(0);
    expect(steps).toEqual(['subida', 'bucket', 'confirmar']);
  });

  // CP-PVE-05: ya pedida (irene, del seed)
  test('con la petición ya pedida el perfil dice «Verificación pendiente» y la API da 409', async ({
    page,
    request,
  }) => {
    await login(page, IRENE);
    await openMyProfile(page);
    await expect(page.getByText(PENDING_BADGE)).toBeVisible();
    await expect(page.getByRole('button', { name: VERIFY_BUTTON })).toHaveCount(0);

    const { token } = await apiLogin(request, IRENE);
    const response = await request.post(`${API_URL}/usuarios/me/verificacion/subida`, {
      headers: auth(token),
      data: { contentType: 'image/png', size: 1024 },
    });
    expect(response.status()).toBe(409);
    expect(await response.json()).toEqual({ error: ALREADY_PENDING });
  });

  // CP-PVE-06: rechazada (pablo, del seed)
  test('con la petición rechazada el perfil dice el motivo y deja volver a pedirla', async ({
    page,
  }) => {
    await login(page, PABLO);
    await openMyProfile(page);

    await expect(page.getByText(REJECTED)).toBeVisible();
    await expect(page.getByRole('button', { name: VERIFY_BUTTON })).toBeVisible();
    await expect(page.getByText(PENDING_BADGE)).toHaveCount(0);
  });

  // CP-PVE-07: permisos y que el documento no se expone
  test('sin sesión da 401, un rider y un admin 403, y el perfil de otra persona no lleva la verificación', async ({
    request,
  }) => {
    for (const path of ['/usuarios/me/verificacion/subida', '/usuarios/me/verificacion']) {
      const anonymous = await request.post(`${API_URL}${path}`, {
        data: { contentType: 'image/png', size: 1024, key: 'x' },
      });
      expect(anonymous.status()).toBe(401);
    }

    for (const account of [DANI, ADMIN]) {
      const { token } = await apiLogin(request, account);
      const upload = await request.post(`${API_URL}/usuarios/me/verificacion/subida`, {
        headers: auth(token),
        data: { contentType: 'image/png', size: 1024 },
      });
      expect(upload.status()).toBe(403);
      expect(await upload.json()).toEqual({ error: NOT_ALLOWED });
      const confirm = await request.post(`${API_URL}/usuarios/me/verificacion`, {
        headers: auth(token),
        data: { key: 'verificaciones/x/y.png' },
      });
      expect(confirm.status()).toBe(403);
      expect(await confirm.json()).toEqual({ error: NOT_ALLOWED });
    }

    // La verificación solo la lleva el perfil propio: nadie más, ni sin sesión, ni el admin
    const irene = await apiLogin(request, IRENE);
    const own = await request.get(`${API_URL}/usuarios/${irene.id}`, {
      headers: auth(irene.token),
    });
    expect((await own.json()).verification).toMatchObject({ status: 'pending' });

    const pablo = await apiLogin(request, PABLO);
    const bruno = await apiLogin(request, BRUNO);
    const admin = await apiLogin(request, ADMIN);
    for (const target of [irene, pablo]) {
      for (const headers of [{}, auth(bruno.token), auth(admin.token)]) {
        const response = await request.get(`${API_URL}/usuarios/${target.id}`, { headers });
        expect(response.status()).toBe(200);
        const body = await response.text();
        expect(JSON.parse(body).verification).toBeNull();
        // Ni la clave del documento ni una URL suya
        expect(body).not.toMatch(/verificaciones\//);
        expect(body).not.toMatch(/blurry|borrosa/i);
      }
    }
  });
});
