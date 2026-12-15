// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * US-11.01 Bloquear a un usuario desde el panel (issue #80) · tests e2e de la tarea S3-T28 (#515)
 * Un test por criterio de aceptación. Necesita el frontend y el backend en marcha y
 * `npm run db:seed` ejecutado (admin@rentit.test es el admin; nacho viene bloqueado del seed).
 *
 * Bloquear es destructivo: ningún test bloquea a un usuario del seed, de los que dependen otros
 * e2e. Cada test que bloquea crea antes su propia cuenta (POST /auth/register) con datos únicos y
 * bloquea solo esa; las cuentas bloqueadas se quedan en la BD, pero no estorban a nadie (su
 * nombre es único, no salen en el catálogo y no se pueden volver a usar). Así los tests se
 * pueden repetir sin volver a cargar el seed.
 *
 * Limitación: el seed solo tiene un admin y la API no permite crear otro, así que «no se puede
 * bloquear a otro admin» no se puede probar aquí: lo cubren los tests de API del backend (#486).
 * El e2e comprueba el caso de uno mismo, que usa el mismo botón oculto (`canBlock`).
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const NACHO = 'nacho';

const BLOCKED_NOTICE = 'Usuario bloqueado.';
const MISSING_REASON = 'Explica el motivo del bloqueo.';
const BLOCKED_LOGIN = 'Tu cuenta está bloqueada. Contacta con el administrador.';
const NO_RESULTS = 'No hay usuarios que coincidan con la búsqueda.';
const USER_NOT_FOUND = 'No hemos encontrado este usuario.';
const ITEM_NOT_FOUND = 'No hemos encontrado este objeto.';
const REASON = 'Ha publicado anuncios engañosos (e2e).';

type Credentials = { email: string; password: string };
type Account = Credentials & { username: string; id: string };
type AdminRow = {
  id: string;
  username: string;
  email: string;
  status: 'active' | 'blocked';
  canBlock: boolean;
};

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Entra con otra cuenta en la misma página: primero se borra la sesión guardada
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
  return (await response.json()).token;
}

// Cuenta nueva con datos únicos: es la única que bloquean los tests
async function newAccount(request: APIRequestContext): Promise<Account> {
  const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = {
    username: `bloqueo_${unique}`,
    email: `bloqueo${unique}@rentit.test`,
    password: PASSWORD,
  };
  const response = await request.post(`${API_URL}/auth/register`, { data: user });
  expect(response.status(), await response.text()).toBe(201);
  const id = (await apiLogin(request, user)).id;
  return { ...user, id };
}

async function apiLogin(request: APIRequestContext, user: Credentials) {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  const body = await response.json();
  return { token: body.token as string, id: body.user.id as string };
}

// Un objeto publicado (sin fotos) por la cuenta indicada; devuelve su id
async function publishItem(
  request: APIRequestContext,
  token: string,
  title: string,
): Promise<string> {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(token),
    data: {
      title,
      description: 'Objeto de prueba para el e2e de bloquear usuarios.',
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

// La lista del admin por la API, con la búsqueda opcional (parámetro `busqueda`)
async function adminUsers(
  request: APIRequestContext,
  adminToken: string,
  busqueda?: string,
): Promise<AdminRow[]> {
  const response = await request.get(`${API_URL}/admin/usuarios`, {
    headers: auth(adminToken),
    params: busqueda === undefined ? {} : { busqueda },
  });
  expect(response.status()).toBe(200);
  return response.json();
}

// El admin bloquea por la API a una cuenta (para los tests que no prueban el panel)
async function blockByApi(request: APIRequestContext, userId: string) {
  const response = await request.post(`${API_URL}/admin/usuarios/${userId}/bloquear`, {
    headers: auth(await apiToken(request, ADMIN)),
    data: { reason: REASON },
  });
  expect(response.status(), await response.text()).toBe(200);
}

async function openUsers(page: Page) {
  await page
    .getByRole('navigation', { name: 'Administración' })
    .getByRole('link', { name: 'Usuarios' })
    .click();
  await expect(page).toHaveURL(/\/admin\/usuarios$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Usuarios' })).toBeVisible();
}

function row(page: Page, username: string): Locator {
  return page.getByRole('row').filter({ has: page.getByText(username, { exact: true }) });
}

function search(page: Page): Locator {
  return page.getByRole('search').getByLabel('Buscar usuarios');
}

function blockButton(page: Page, username: string): Locator {
  return row(page, username).getByRole('button', { name: `Bloquear a ${username}` });
}

function blockDialog(page: Page, username: string): Locator {
  return page.getByRole('dialog', { name: `¿Bloquear a ${username}?` });
}

test.describe('US-11.01 Bloquear a un usuario desde el panel', () => {
  // Criterio 1
  test('el panel tiene la sección «Usuarios» con la lista y la búsqueda por nombre o correo', async ({
    page,
    request,
  }) => {
    const account = await newAccount(request);
    await login(page, ADMIN);
    await expect(page).toHaveURL(/\/admin$/);
    const menu = page.getByRole('navigation', { name: 'Administración' });
    for (const section of ['Resumen', 'Usuarios', 'Objetos', 'Riders activos', 'Solicitudes']) {
      await expect(menu.getByRole('link', { name: section })).toBeVisible();
    }

    await openUsers(page);
    await expect(
      page.getByRole('columnheader', { name: 'Usuario', exact: true }),
    ).toBeVisible();
    for (const column of ['Correo electrónico', 'Fecha de alta', 'Estado']) {
      await expect(page.getByRole('columnheader', { name: column })).toBeVisible();
    }
    // La cuenta nueva sale con su correo y «Activo»; nacho (del seed) ya sale «Bloqueado»
    await expect(row(page, account.username)).toContainText(account.email);
    await expect(row(page, account.username)).toContainText('Activo');
    await expect(row(page, NACHO)).toContainText('Bloqueado');

    // Por nombre: solo sale esa cuenta
    await search(page).fill(account.username);
    await expect(page.getByRole('row')).toHaveCount(2); // cabecera + la cuenta
    await expect(row(page, account.username)).toBeVisible();
    await expect(row(page, NACHO)).toHaveCount(0);

    // Por correo, sin distinguir mayúsculas
    await search(page).fill(account.email.toUpperCase());
    await expect(page.getByRole('row')).toHaveCount(2);
    await expect(row(page, account.username)).toContainText(account.email);

    // Sin resultados
    await search(page).fill(`${account.username}_no_existe`);
    await expect(page.getByText(NO_RESULTS)).toBeVisible();

    // La API: el parámetro es `busqueda`
    const adminToken = await apiToken(request, ADMIN);
    const byName = await adminUsers(request, adminToken, account.username);
    expect(byName.map((user) => user.username)).toEqual([account.username]);
    const byEmail = await adminUsers(request, adminToken, account.email);
    expect(byEmail.map((user) => user.username)).toEqual([account.username]);
    const all = await adminUsers(request, adminToken);
    expect(all.length).toBeGreaterThan(byName.length);
  });

  // Criterio 2
  test('al bloquear con motivo y confirmar, la fila pasa a «Bloqueado» y sale «Usuario bloqueado.»', async ({
    page,
    request,
  }) => {
    const account = await newAccount(request);
    await login(page, ADMIN);
    await openUsers(page);
    await search(page).fill(account.username);
    await expect(row(page, account.username)).toContainText('Activo');

    await blockButton(page, account.username).click();
    const dialog = blockDialog(page, account.username);
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Motivo').fill(REASON);
    await dialog.getByRole('button', { name: 'Bloquear', exact: true }).click();

    await expect(page.getByText(BLOCKED_NOTICE)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    // Sigue en la lista, con la fila en «Bloqueado» y sin el botón
    await expect(page).toHaveURL(/\/admin\/usuarios$/);
    await expect(row(page, account.username)).toContainText('Bloqueado');
    await expect(row(page, account.username)).not.toContainText('Activo');
    await expect(blockButton(page, account.username)).toHaveCount(0);

    // Y se queda así al volver a pedir la lista
    await page.reload();
    await search(page).fill(account.username);
    await expect(row(page, account.username)).toContainText('Bloqueado');
    const adminToken = await apiToken(request, ADMIN);
    const [saved] = await adminUsers(request, adminToken, account.username);
    expect(saved).toMatchObject({ status: 'blocked', canBlock: false });
  });

  // Criterio 3
  test('el usuario bloqueado pierde sus sesiones y al entrar ve que su cuenta está bloqueada', async ({
    page,
    browser,
    request,
  }) => {
    const account = await newAccount(request);

    // El usuario tiene la sesión abierta en su navegador y en la API
    const userContext = await browser.newContext();
    const userPage = await userContext.newPage();
    await login(userPage, account);
    await expect(userPage.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
    const { token } = await apiLogin(request, account);
    const before = await request.get(`${API_URL}/usuarios/me/objetos`, { headers: auth(token) });
    expect(before.status()).toBe(200);

    // El admin lo bloquea desde el panel
    await login(page, ADMIN);
    await openUsers(page);
    await search(page).fill(account.username);
    await blockButton(page, account.username).click();
    const dialog = blockDialog(page, account.username);
    await dialog.getByLabel('Motivo').fill(REASON);
    await dialog.getByRole('button', { name: 'Bloquear', exact: true }).click();
    await expect(page.getByText(BLOCKED_NOTICE)).toBeVisible();

    // Sus sesiones ya no valen: la API responde 401 y, en su navegador, la siguiente página que
    // pide datos lo saca a «Iniciar sesión»
    const after = await request.get(`${API_URL}/usuarios/me/objetos`, { headers: auth(token) });
    expect(after.status()).toBe(401);
    await userPage.goto('/mis-solicitudes');
    await expect(userPage).toHaveURL(/\/login/);
    await expect(userPage.getByRole('link', { name: 'Mi perfil' })).toHaveCount(0);

    // Al entrar de nuevo, ve el motivo por el que no puede
    await userPage.getByLabel('Correo electrónico').fill(account.email);
    await userPage.getByLabel('Contraseña', { exact: true }).fill(account.password);
    await userPage.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(userPage.getByText(BLOCKED_LOGIN)).toBeVisible();
    await expect(userPage).toHaveURL(/\/login/);
    await expect(userPage.getByRole('link', { name: 'Mi perfil' })).toHaveCount(0);
    const retry = await request.post(`${API_URL}/auth/login`, { data: account });
    expect(retry.status()).toBe(403);
    await userContext.close();
  });

  // Criterio 4
  test('su perfil y sus objetos dejan de verse', async ({ page, request }) => {
    const account = await newAccount(request);
    const title = `Objeto bloqueo e2e ${account.username}`;
    const itemId = await publishItem(request, (await apiLogin(request, account)).token, title);

    // Antes de bloquear se ven: el perfil, la ficha y el catálogo
    await page.goto(`/usuarios/${account.id}`);
    await expect(page.getByRole('heading', { level: 1, name: account.username })).toBeVisible();
    await page.goto(`/objetos/${itemId}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await page.goto(`/buscar?q=${encodeURIComponent(title)}`);
    await expect(page.locator('.search-results').getByRole('link', { name: title })).toBeVisible();

    await blockByApi(request, account.id);

    await page.goto(`/usuarios/${account.id}`);
    await expect(page.getByText(USER_NOT_FOUND)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: account.username })).toHaveCount(0);
    expect((await request.get(`${API_URL}/usuarios/${account.id}`)).status()).toBe(404);

    await page.goto(`/objetos/${itemId}`);
    await expect(page.getByRole('heading', { name: 'No hemos encontrado este objeto' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: title })).toHaveCount(0);
    const detail = await request.get(`${API_URL}/objetos/${itemId}`);
    expect(detail.status()).toBe(404);
    expect((await detail.json()).error).toBe(ITEM_NOT_FOUND);

    await page.goto(`/buscar?q=${encodeURIComponent(title)}`);
    await expect(page.getByRole('heading', { name: `Resultados para «${title}»` })).toBeVisible();
    await expect(page.locator('.search-results').getByRole('link', { name: title })).toHaveCount(0);
    const { items } = await (
      await request.get(`${API_URL}/objetos`, { params: { q: title } })
    ).json();
    expect(items).toHaveLength(0);
  });

  // Criterio 5
  test('sin motivo se muestra «Explica el motivo del bloqueo.» y no se bloquea', async ({
    page,
    request,
  }) => {
    const account = await newAccount(request);
    await login(page, ADMIN);
    await openUsers(page);
    await search(page).fill(account.username);

    await blockButton(page, account.username).click();
    const dialog = blockDialog(page, account.username);
    const reason = dialog.getByLabel('Motivo');
    // Vacío y solo con espacios cuentan como sin motivo
    for (const text of ['', '   ']) {
      await reason.fill(text);
      await dialog.getByRole('button', { name: 'Bloquear', exact: true }).click();
      await expect(dialog.getByText(MISSING_REASON)).toBeVisible();
      await expect(reason).toHaveAttribute('aria-invalid', 'true');
    }
    // La ventana sigue abierta, no hay aviso de bloqueo y la fila sigue «Activo»
    await expect(page.getByText(BLOCKED_NOTICE)).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row(page, account.username)).toContainText('Activo');
    await expect(blockButton(page, account.username)).toBeVisible();

    // La API también lo rechaza, y el usuario sigue pudiendo entrar
    const adminToken = await apiToken(request, ADMIN);
    const rejected = await request.post(`${API_URL}/admin/usuarios/${account.id}/bloquear`, {
      headers: auth(adminToken),
      data: { reason: '  ' },
    });
    expect(rejected.status()).toBe(400);
    expect((await rejected.json()).error).toBe(MISSING_REASON);
    const [saved] = await adminUsers(request, adminToken, account.username);
    expect(saved.status).toBe('active');
    expect((await request.post(`${API_URL}/auth/login`, { data: account })).status()).toBe(200);
  });

  // Criterio 6
  test('un admin no puede bloquearse a sí mismo: su fila no tiene el botón y la API lo rechaza', async ({
    page,
    request,
  }) => {
    const account = await newAccount(request);
    await login(page, ADMIN);
    await openUsers(page);

    // Ni uno mismo ni el resto de admins tienen botón; los usuarios activos, sí
    await search(page).fill(account.username);
    await expect(blockButton(page, account.username)).toBeVisible();
    await search(page).fill(ADMIN.email);
    const own = row(page, 'admin (tú)');
    await expect(own).toBeVisible();
    await expect(own.getByRole('button')).toHaveCount(0);

    const adminToken = await apiToken(request, ADMIN);
    const [me] = await adminUsers(request, adminToken, ADMIN.email);
    expect(me).toMatchObject({ username: 'admin', canBlock: false });
    const response = await request.post(`${API_URL}/admin/usuarios/${me.id}/bloquear`, {
      headers: auth(adminToken),
      data: { reason: REASON },
    });
    expect(response.status()).toBe(403);
    expect((await response.json()).error).toBe('No puedes bloquearte a ti mismo.');

    // Sigue activo y con la sesión abierta
    const [after] = await adminUsers(request, adminToken, ADMIN.email);
    expect(after.status).toBe('active');
  });
});
