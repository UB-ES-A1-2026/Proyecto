// Cabecera US-03.05 Ver la foto de quien publica en la ficha de un objeto (issue #453) · tests e2e de la tarea #523
// Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 10/12/2026

/**
 * Datos: el Taladro percutor Bosch del seed pertenece a ana y nunca cambia estos tests.
 * Nadie tiene foto de perfil en el seed y el entorno local/CI no tiene S3. Por eso los tests
 * 1 y 3 simulan owner.photo y la respuesta de la imagen con page.route; los demás usan el seed real.
 */
import { test, expect, type APIRequestContext } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const ITEM_TITLE = 'Taladro percutor Bosch';
const OWNER_PHOTO = 'https://fotos.rentit.test/usuarios/ana.png';

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function findDrill(request: APIRequestContext) {
  const response = await request.get(`${API_URL}/objetos`, {
    params: { q: ITEM_TITLE },
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  const item = body.items.find((candidate: { title: string }) => candidate.title === ITEM_TITLE);
  expect(item).toBeTruthy();
  return item as { id: string };
}

test.describe('US-03.05 Ver la foto de quien publica en la ficha de un objeto', () => {
  // Criterio 1
  test('con foto simulada se muestra la foto redonda de ana sin inicial', async ({
    page,
    request,
  }) => {
    const item = await findDrill(request);
    await page.route(`**/api/objetos/${item.id}`, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: {
          ...body,
          owner: { ...body.owner, photo: OWNER_PHOTO },
        },
      });
    });
    await page.route(OWNER_PHOTO, (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX }),
    );

    await page.goto(`/objetos/${item.id}`);

    const owner = page.getByRole('region', { name: 'Propietario' });
    await expect(owner).toContainText('Publicado por ana');
    const avatar = owner.locator('.user-avatar');
    const photo = avatar.locator('img');
    await expect(photo).toBeVisible();
    await expect(photo).toHaveAttribute('src', OWNER_PHOTO);
    await expect(avatar).toHaveCSS('border-radius', '50%');
    await expect(avatar).toHaveCSS('overflow', 'hidden');
    await expect(avatar.getByText('A', { exact: true })).toHaveCount(0);
  });

  // Criterio 2
  test('sin foto real se muestra la inicial A en el círculo', async ({ page, request }) => {
    const item = await findDrill(request);
    await page.goto(`/objetos/${item.id}`);

    const owner = page.getByRole('region', { name: 'Propietario' });
    await expect(owner).toContainText('Publicado por ana');
    const avatar = owner.locator('.user-avatar');
    await expect(avatar).toContainText('A');
    await expect(avatar).toHaveCSS('border-radius', '50%');
    await expect(avatar.locator('img')).toHaveCount(0);
  });

  // Error
  test('si la foto simulada responde 404 se muestra la inicial sin imagen rota', async ({
    page,
    request,
  }) => {
    const item = await findDrill(request);
    await page.route(`**/api/objetos/${item.id}`, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: {
          ...body,
          owner: { ...body.owner, photo: OWNER_PHOTO },
        },
      });
    });
    await page.route(OWNER_PHOTO, (route) => route.fulfill({ status: 404 }));

    await page.goto(`/objetos/${item.id}`);

    const owner = page.getByRole('region', { name: 'Propietario' });
    const avatar = owner.locator('.user-avatar');
    await expect(avatar).toContainText('A');
    await expect(avatar).toHaveCSS('border-radius', '50%');
    await expect(avatar.locator('img')).toHaveCount(0);
  });

  // Criterio 3
  test('la API real devuelve solo id, username y photo como datos públicos del propietario', async ({
    request,
  }) => {
    const item = await findDrill(request);
    const response = await request.get(`${API_URL}/objetos/${item.id}`);
    expect(response.status()).toBe(200);
    const body = await response.json();

    // Tarea #767: owner.verified (US-11.06). Generado con asistencia de IA – revisado por Alex, 14/12/2026
    expect(Object.keys(body.owner).sort()).toEqual(['id', 'photo', 'username', 'verified']);
    expect(body.owner.username).toBe('ana');
    expect(body.owner.photo === null || typeof body.owner.photo === 'string').toBe(true);
    const json = JSON.stringify(body);
    expect(json).not.toContain('email');
    expect(json).not.toContain('@rentit.test');
  });

  // Criterio 4
  test('ana lleva desde el propietario al perfil público', async ({ page, request }) => {
    const item = await findDrill(request);
    await page.goto(`/objetos/${item.id}`);

    const owner = page.getByRole('region', { name: 'Propietario' });
    await owner.getByRole('link', { name: 'ana' }).click();

    await expect(page).toHaveURL(/\/usuarios\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'ana' })).toBeVisible();
  });
});
