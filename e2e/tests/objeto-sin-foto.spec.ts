// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { test, expect, type APIRequestContext } from '@playwright/test';

/**
 * US-03.07 Ver la ficha de un objeto sin foto sin un hueco vacío (issue #533) · tests e2e de la tarea #538
 * Un test por criterio de aceptación (los criterios 1 y 2 van juntos). Necesita el frontend y el backend en marcha y `npm run db:seed`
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
const ELECTRONICS = 'Electrónica';

type Owner = {
  username: string;
  email: string;
  password: string;
  token: string;
  id: string;
};

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Propietario nuevo con datos únicos
async function newOwner(request: APIRequestContext): Promise<Owner> {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = {
    username: `sinfoto_${id}`,
    email: `sinfoto${id}@rentit.test`,
    password: PASSWORD,
  };
  const registered = await request.post(`${API_URL}/auth/register`, {
    data: user,
  });
  expect(registered.status()).toBe(201);
  const session = await request.post(`${API_URL}/auth/login`, {
    data: { email: user.email, password: user.password },
  });
  expect(session.status()).toBe(200);
  const { token } = await session.json();
  const me = await request.get(`${API_URL}/usuarios/me`, {
    headers: auth(token),
  });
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
      description: 'Objeto de prueba para el e2e de la ficha de un objeto sin foto.',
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
      data: {
        reason: 'other',
        details: 'Limpieza del e2e de objeto sin foto.',
      },
    });
  }
}

test.describe('US-03.07 Ver la ficha de un objeto sin foto sin un hueco vacío', () => {
  test.use({ reducedMotion: 'reduce' });

  // Criterios 1 y 2
  test('en la ficha, el hueco sin foto es más bajo que con foto y lo dice', async ({
    page,
    request,
  }) => {
    const owner = await newOwner(request);
    const title = `Ficha sin foto ${Date.now()}`;
    const id = await publishItem(request, owner, title, TOOLS);
    const otherId = await publishItem(
      request,
      owner,
      `Electrónica sin foto ${Date.now()}`,
      ELECTRONICS,
    );

    try {
      await page.goto(`/objetos/${id}`);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const empty = page.locator('.item-gallery-empty');
      await expect(empty).toBeVisible();
      await expect(empty.getByText(NO_PHOTOS)).toBeVisible();
      await expect(empty.locator('.icon')).toBeVisible();
      const toolsIcon = (await empty.locator('.icon').getAttribute('style')) ?? '';
      expect(toolsIcon).toContain('--icon-url');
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

      // El icono es el de la categoría: un objeto de «Electrónica» sin fotos lleva uno distinto
      await page.unroute(`**/api/objetos/${id}`);
      await page.goto(`/objetos/${otherId}`);
      const othersIcon = await page.locator('.item-gallery-empty .icon').getAttribute('style');
      expect(othersIcon).not.toBe(toolsIcon);
    } finally {
      await withdrawAsAdmin(request, [id, otherId]);
    }
  });

  // Criterio 2, en móvil: el hueco no ensancha la página (min-height × aspect-ratio desbordaba)
  test('en un móvil de 360 px, la ficha sin foto no se desplaza en horizontal', async ({
    page,
    request,
  }) => {
    const owner = await newOwner(request);
    const title = `Móvil sin foto ${Date.now()}`;
    const id = await publishItem(request, owner, title, TOOLS);

    try {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(`/objetos/${id}`);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      const empty = page.locator('.item-gallery-empty');
      await expect(empty).toBeVisible();

      const box = await empty.boundingBox();
      expect(box?.width ?? 0).toBeLessThanOrEqual(360);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(144);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBe(clientWidth);
    } finally {
      await withdrawAsAdmin(request, [id]);
    }
  });

  // Criterio 3
  test('un objeto con fotos no enseña el hueco sin foto en la ficha', async ({ page, request }) => {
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
      await expect(page.locator('.item-gallery-empty')).toHaveCount(0);
      await expect(page.getByText(NO_PHOTOS)).toHaveCount(0);
    } finally {
      await withdrawAsAdmin(request, [id]);
    }
  });
});
