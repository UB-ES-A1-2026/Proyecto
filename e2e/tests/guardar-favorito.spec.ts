// Cabecera US-02.06 Guardar un objeto en favoritos (issue #55) · tests e2e de la tarea #606
// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 12/12/2026
//
// Datos: bruno tiene en el seed tres favoritos de ana (la «Escalera de aluminio de 3 peldaños», el
// «Cortacésped eléctrico» y la «Tienda de campaña», pausada). Los tests guardan y quitan el
// «Taladro percutor Bosch» de ana como vecino2, que no tiene favoritos, y antes de cada test lo
// dejan sin guardar por la API: el spec se puede repetir sin volver a cargar el seed.
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const VECINO = { email: 'vecino2@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD };
const ITEM = 'Taladro percutor Bosch';
const BRUNO_FAVORITE = 'Escalera de aluminio de 3 peldaños';
const SAVE = 'Guardar en favoritos';
const REMOVE = 'Quitar de favoritos';
const SAVE_ERROR = 'No se ha podido guardar. Inténtalo de nuevo.';

type Credentials = { email: string; password: string };

async function login(page: Page, user: Credentials) {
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

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function findItemId(request: APIRequestContext, title: string): Promise<string> {
  const response = await request.get(`${API_URL}/objetos`, { params: { q: title } });
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: Array<{ id: string; title: string }> };
  const item = items.find((candidate) => candidate.title === title);
  expect(item, `No está «${title}»: falta el seed`).toBeTruthy();
  return item!.id;
}

async function favoriteIds(request: APIRequestContext, token: string): Promise<string[]> {
  const response = await request.get(`${API_URL}/usuarios/me/favoritos/ids`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { itemIds: string[] }).itemIds;
}

// La tarjeta de un objeto en «Buscar».
function card(page: Page, title: string): Locator {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

let itemId: string;
let vecinoToken: string;

test.beforeEach(async ({ request }) => {
  itemId = await findItemId(request, ITEM);
  vecinoToken = await apiToken(request, VECINO);
  // El taladro empieza sin guardar, aunque una ejecución anterior se cortara a medias.
  const reset = await request.delete(`${API_URL}/objetos/${itemId}/favorito`, {
    headers: auth(vecinoToken),
  });
  expect(reset.status()).toBe(204);
});

test.describe('US-02.06 Guardar un objeto en favoritos', () => {
  test('criterios 1 y 2: el corazón de la tarjeta guarda el objeto y lo quita, y se mantiene al recargar', async ({
    page,
    request,
  }) => {
    await login(page, VECINO);
    await page.goto(`/buscar?q=${encodeURIComponent('taladro')}`);

    const heart = card(page, ITEM).getByRole('button', { name: SAVE });
    await expect(heart).toBeVisible();
    await heart.click();
    await expect(card(page, ITEM).getByRole('button', { name: REMOVE })).toBeVisible();
    await expect.poll(() => favoriteIds(request, vecinoToken)).toContain(itemId);

    await page.reload();
    await expect(card(page, ITEM).getByRole('button', { name: REMOVE })).toBeVisible();

    await card(page, ITEM).getByRole('button', { name: REMOVE }).click();
    await expect(card(page, ITEM).getByRole('button', { name: SAVE })).toBeVisible();
    await expect.poll(() => favoriteIds(request, vecinoToken)).not.toContain(itemId);
  });

  test('criterios 1 y 2: en la ficha, el corazón está junto al título y guarda el objeto', async ({
    page,
    request,
  }) => {
    await login(page, VECINO);
    await page.goto(`/objetos/${itemId}`);

    await expect(page.getByRole('heading', { level: 1, name: ITEM })).toBeVisible();
    await page.getByRole('button', { name: SAVE }).click();
    await expect(page.getByRole('button', { name: REMOVE })).toBeVisible();
    await expect.poll(() => favoriteIds(request, vecinoToken)).toEqual(
      expect.arrayContaining([itemId]),
    );

    // Lo guardado en la ficha también sale relleno en las tarjetas.
    await page.goto(`/buscar?q=${encodeURIComponent('taladro')}`);
    await expect(card(page, ITEM).getByRole('button', { name: REMOVE })).toBeVisible();
  });

  test('criterio 1: sin corazón en los objetos propios', async ({ page }) => {
    await login(page, ANA);
    await page.goto(`/buscar?q=${encodeURIComponent('taladro')}`);
    await expect(card(page, ITEM)).toBeVisible();
    await expect(card(page, ITEM).getByRole('button', { name: SAVE })).toHaveCount(0);

    await page.goto(`/objetos/${itemId}`);
    await expect(page.getByRole('heading', { level: 1, name: ITEM })).toBeVisible();
    await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0);
  });

  test('criterio 3: sin sesión pasa por «Iniciar sesión» y al volver el objeto queda guardado', async ({
    page,
    request,
  }) => {
    await page.goto(`/objetos/${itemId}`);
    await page.getByRole('button', { name: SAVE }).click();

    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel('Correo electrónico').fill(VECINO.email);
    await page.getByLabel('Contraseña', { exact: true }).fill(VECINO.password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    await expect(page).toHaveURL(new RegExp(`/objetos/${itemId}$`));
    await expect(page.getByRole('button', { name: REMOVE })).toBeVisible();
    await expect.poll(() => favoriteIds(request, vecinoToken)).toContain(itemId);
  });

  test('criterio 4: los favoritos son privados', async ({ request }) => {
    const brunoToken = await apiToken(request, BRUNO);
    const brunoFavorite = await findItemId(request, BRUNO_FAVORITE);

    // bruno ve los suyos; vecino2 no ve los de bruno.
    expect(await favoriteIds(request, brunoToken)).toContain(brunoFavorite);
    expect(await favoriteIds(request, vecinoToken)).not.toContain(brunoFavorite);

    // La ficha no dice quién lo ha guardado, y sin sesión no hay lista de favoritos.
    const detail = await request.get(`${API_URL}/objetos/${brunoFavorite}`);
    expect(detail.status()).toBe(200);
    expect(JSON.stringify(await detail.json())).not.toMatch(/favorit/i);
    expect((await request.get(`${API_URL}/usuarios/me/favoritos/ids`)).status()).toBe(401);
  });

  test('una cuenta de rider no ve el corazón y la API no le deja guardar', async ({
    page,
    request,
  }) => {
    // Los riders no ven las fichas (#304): la ficha los lleva a «Trabajos», sin corazón.
    await login(page, DANI);
    await page.goto(`/objetos/${itemId}`);
    await expect(page).toHaveURL(/\/trabajos$/);
    await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0);

    const response = await request.put(`${API_URL}/objetos/${itemId}/favorito`, {
      headers: auth(await apiToken(request, DANI)),
    });
    expect(response.status()).toBe(403);
    expect(await response.json()).toEqual({
      error: 'Las cuentas de rider no pueden guardar favoritos.',
    });
  });

  test('error: si falla al guardar, avisa y el corazón vuelve como estaba', async ({
    page,
    request,
  }) => {
    await login(page, VECINO);
    await page.route('**/api/objetos/*/favorito', (route) =>
      route.fulfill({
        status: 500,
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { error: 'Error interno' },
      }),
    );
    await page.goto(`/objetos/${itemId}`);

    await page.getByRole('button', { name: SAVE }).click();

    await expect(page.getByRole('alert').filter({ hasText: SAVE_ERROR })).toBeVisible();
    await expect(page.getByRole('button', { name: SAVE })).toBeVisible();
    expect(await favoriteIds(request, vecinoToken)).not.toContain(itemId);
  });
});
