// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * US-03.07 Ver igual un objeto sin foto en toda la app (issue #533) · tests e2e de la tarea #538
 * Un test por criterio de aceptación. Necesita el frontend y el backend en marcha y `npm run db:seed`
 * ejecutado (solo para las categorías y el usuario admin).
 *
 * Datos: cada test crea por la API un propietario nuevo (POST /auth/register) con un objeto propio
 * sin fotos, con el título único, y lo retira al acabar (el seed no se toca). El seed no sube
 * fotos, así que el objeto «con foto» del criterio 3 es la respuesta de la ficha con una foto
 * simulada con `page.route`.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const NO_PHOTOS = 'Este objeto no tiene fotos.';
const TOOLS = 'Herramientas y bricolaje';
const OTHERS = 'Otros';

type Owner = { username: string; email: string; password: string; token: string; id: string };

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function login(page: Page, user: { email: string; password: string }) {
  await page.goto('/login');
  await page.evaluate(() => window.localStorage.clear());
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

// Propietario nuevo con datos únicos
async function newOwner(request: APIRequestContext): Promise<Owner> {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = { username: `sinfoto_${id}`, email: `sinfoto${id}@rentit.test`, password: PASSWORD };
  const registered = await request.post(`${API_URL}/auth/register`, { data: user });
  expect(registered.status()).toBe(201);
  const session = await request.post(`${API_URL}/auth/login`, {
    data: { email: user.email, password: user.password },
  });
  expect(session.status()).toBe(200);
  const { token } = await session.json();
  const me = await request.get(`${API_URL}/usuarios/me`, { headers: auth(token) });
  expect(me.status()).toBe(200);
  return { ...user, token, id: (await me.json()).id };
}

// Publica un objeto sin fotos en una categoría; devuelve su id
async function publishItem(
  request: APIRequestContext,
  owner: Owner,
  title: string,
  category: string,
): Promise<string> {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const categoryId = categories.find((candidate) => candidate.name === category)?.id;
  expect(categoryId, `No está la categoría «${category}»: falta el seed`).toBeTruthy();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(owner.token),
    data: {
      title,
      description: 'Objeto de prueba para el e2e del marcador de objeto sin foto.',
      categoryId,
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

async function withdrawAsAdmin(request: APIRequestContext, itemIds: string[]) {
  const session = await request.post(`${API_URL}/auth/login`, { data: ADMIN });
  const { token } = await session.json();
  for (const itemId of itemIds) {
    await request.post(`${API_URL}/admin/objetos/${itemId}/retirar`, {
      headers: auth(token),
      data: { reason: 'other', details: 'Limpieza del e2e de objeto sin foto.' },
    });
  }
}

// El icono del marcador es una máscara CSS: lo que cambia con la categoría es su `--icon-url`
async function iconUrl(placeholder: ReturnType<Page['locator']>): Promise<string> {
  const style = await placeholder.locator('.icon').getAttribute('style');
  expect(style).toContain('--icon-url');
  return style ?? '';
}

test.describe('US-03.07 Ver igual un objeto sin foto en toda la app', () => {
  test.use({ reducedMotion: 'reduce' });

  // Criterio 1: tarjetas de búsqueda
  test('en la búsqueda, la tarjeta sin foto lleva el icono de su categoría', async ({
    page,
    request,
  }) => {
    const owner = await newOwner(request);
    const suffix = Date.now();
    const tools = `Taladro sin foto ${suffix}`;
    const others = `Cosa sin foto ${suffix}`;
    const ids = [
      await publishItem(request, owner, tools, TOOLS),
      await publishItem(request, owner, others, OTHERS),
    ];

    try {
      await page.goto(`/buscar?q=${encodeURIComponent(`sin foto ${suffix}`)}`);
      const results = page.locator('.search-results');
      const toolsCard = results.locator('.item-card').filter({ hasText: tools });
      const othersCard = results.locator('.item-card').filter({ hasText: others });

      const toolsPlaceholder = toolsCard.getByRole('img', { name: 'Sin foto' });
      const othersPlaceholder = othersCard.getByRole('img', { name: 'Sin foto' });
      await expect(toolsPlaceholder).toBeVisible();
      await expect(othersPlaceholder).toBeVisible();
      await expect(toolsCard.locator('.item-card-media img')).toHaveCount(0);

      // Cada categoría tiene su icono: el de «Herramientas» no es el genérico de «Otros»
      expect(await iconUrl(toolsPlaceholder)).not.toBe(await iconUrl(othersPlaceholder));
    } finally {
      await withdrawAsAdmin(request, ids);
    }
  });

  // Criterio 1: perfil público
  test('en el perfil público, el objeto sin foto usa el mismo marcador', async ({
    page,
    request,
  }) => {
    const owner = await newOwner(request);
    const title = `Perfil sin foto ${Date.now()}`;
    const id = await publishItem(request, owner, title, TOOLS);

    try {
      await page.goto(`/usuarios/${owner.id}`);
      const card = page.locator('.item-card').filter({ hasText: title });
      await expect(card.getByRole('img', { name: 'Sin foto' })).toBeVisible();
      await expect(card.locator('.item-photo-placeholder')).toHaveCount(1);
    } finally {
      await withdrawAsAdmin(request, [id]);
    }
  });

  // Criterio 1: «Mis objetos»
  test('en «Mis objetos», la fila del objeto sin foto usa el mismo marcador', async ({
    page,
    request,
  }) => {
    const owner = await newOwner(request);
    const title = `Mis objetos sin foto ${Date.now()}`;
    const id = await publishItem(request, owner, title, TOOLS);

    try {
      await login(page, owner);
      await page
        .getByRole('navigation', { name: 'Principal' })
        .getByRole('link', { name: 'Mis objetos' })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: 'Mis objetos' })).toBeVisible();
      const row = page.locator('.item-row').filter({ hasText: title });
      await expect(row.locator('.item-photo .item-photo-placeholder')).toBeVisible();
      await expect(row.locator('.item-photo img')).toHaveCount(0);
    } finally {
      await withdrawAsAdmin(request, [id]);
    }
  });

  // Criterio 2
  test('en la ficha, el hueco sin foto es más bajo que con foto y lo dice', async ({
    page,
    request,
  }) => {
    const owner = await newOwner(request);
    const title = `Ficha sin foto ${Date.now()}`;
    const id = await publishItem(request, owner, title, TOOLS);

    try {
      await page.goto(`/objetos/${id}`);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const empty = page.locator('.item-gallery-empty');
      await expect(empty).toBeVisible();
      await expect(empty.getByText(NO_PHOTOS)).toBeVisible();
      await expect(empty.locator('.icon')).toBeVisible();
      const emptyHeight = (await empty.boundingBox())?.height ?? 0;

      // El mismo objeto con una foto (simulada en la respuesta de la API): la galería es más alta
      const photo = `data:image/svg+xml,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#999"/></svg>',
      )}`;
      await page.route(`**/api/objetos/${id}`, async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        await route.fulfill({
          response,
          json: { ...body, photos: [{ id: 'foto-simulada', url: photo }] },
        });
      });
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const gallery = page.locator('.item-gallery-main');
      await expect(gallery).toBeVisible();
      await expect(page.locator('.item-gallery-empty')).toHaveCount(0);
      const photoHeight = (await gallery.boundingBox())?.height ?? 0;

      expect(emptyHeight).toBeGreaterThan(0);
      expect(emptyHeight).toBeLessThan(photoHeight);
    } finally {
      await withdrawAsAdmin(request, [id]);
    }
  });

  // Criterio 3
  test('un objeto con fotos no enseña el marcador en la ficha', async ({ page, request }) => {
    const owner = await newOwner(request);
    const title = `Con foto ${Date.now()}`;
    const id = await publishItem(request, owner, title, TOOLS);

    try {
      const photo = `data:image/svg+xml,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#999"/></svg>',
      )}`;
      await page.route(`**/api/objetos/${id}`, async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        await route.fulfill({
          response,
          json: { ...body, photos: [{ id: 'foto-simulada', url: photo }] },
        });
      });
      await page.goto(`/objetos/${id}`);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.locator('.item-gallery-photo')).toBeVisible();
      await expect(page.locator('.item-photo-placeholder')).toHaveCount(0);
      await expect(page.getByText(NO_PHOTOS)).toHaveCount(0);
    } finally {
      await withdrawAsAdmin(request, [id]);
    }
  });
});
