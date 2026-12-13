// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * US-03.08 Filtrar los objetos por distancia a un barrio (issue #589) · tests e2e de la tarea #654
 * Un test por criterio de aceptación y por error (casos CP-DIS-01..07 de docs/testing.md).
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado.
 *
 * Otros specs publican objetos en Sants, Gràcia y Poblenou, así que lo que sale se compara con
 * `GET /api/objetos` en el momento del test, no con números fijos. Del seed se usa:
 * - Sants tiene objetos, Les Corts está a 2,2 km y Gràcia a 4,5 km.
 * - El Raval no tiene ninguno a 3 km o menos (Gràcia está a 3,4 km y Sants a 3,7 km), y ningún
 *   spec publica allí.
 * Que la distancia y el orden se calculen bien lo prueba `backend/tests/api/searchDistance.test.ts`.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const DISTANCE_ERROR = 'Elige un barrio para filtrar por distancia.';

type SearchItem = { id: string; title: string; neighborhood: string; distanceKm: number | null };
type SearchResponse = { items: SearchItem[]; total: number };

const kilometres = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

function filtersPanel(page: Page) {
  return page.getByRole('form', { name: 'Filtros' });
}

function neighborhoodSelect(page: Page) {
  return filtersPanel(page).getByLabel('Barrio');
}

function distanceSelect(page: Page) {
  return filtersPanel(page).getByLabel('Distancia');
}

// La lista de barrios llega de la API: hasta entonces no se puede elegir.
async function waitForNeighborhoods(page: Page) {
  await expect(neighborhoodSelect(page).locator('option', { hasText: 'Sants' })).toHaveCount(1);
}

function cards(page: Page) {
  return page.locator('.search-result-card');
}

async function filterBy(page: Page, neighborhood: string | null, distance: string) {
  await waitForNeighborhoods(page);
  if (neighborhood) await neighborhoodSelect(page).selectOption({ label: neighborhood });
  await distanceSelect(page).selectOption({ label: distance });
  // Los filtros se aplican solos al elegirlos: se espera a que la distancia llegue a la URL.
  const km = distance.match(/(\d+) km/)?.[1];
  if (neighborhood && km) await expect(page).toHaveURL(new RegExp(`maxDistanceKm=${km}`));
}

async function searchFromApi(
  request: APIRequestContext,
  neighborhood: string,
  maxDistanceKm?: number,
  page = 1,
): Promise<SearchResponse> {
  const params = new URLSearchParams({ neighborhood, page: String(page) });
  if (maxDistanceKm) params.set('maxDistanceKm', String(maxDistanceKm));
  const response = await request.get(`${API_URL}/objetos?${params}`);
  expect(response.status()).toBe(200);
  return response.json();
}

// Todas las páginas de la API, para no dar por hecho que todo cabe en la primera: si la suite se
// repite sin `db:seed`, otros specs van publicando objetos en Sants.
async function allFromApi(
  request: APIRequestContext,
  neighborhood: string,
  maxDistanceKm: number,
): Promise<SearchItem[]> {
  const items: SearchItem[] = [];
  for (let page = 1; ; page += 1) {
    const response = await searchFromApi(request, neighborhood, maxDistanceKm, page);
    items.push(...response.items);
    if (response.items.length === 0 || items.length >= response.total) return items;
  }
}

// Lo que dice la tarjeta junto al barrio: «en este barrio» a 0 km y «a 2,2 km» si no.
function distanceText({ neighborhood, distanceKm }: SearchItem): string {
  const where = distanceKm === 0 ? 'en este barrio' : `a ${kilometres.format(distanceKm!)} km`;
  return `${neighborhood} · ${where}`;
}

// Los títulos de las tarjetas, en el orden en que salen, cuando ya hay `count`.
async function resultTitles(page: Page, count: number): Promise<string[]> {
  await expect(cards(page)).toHaveCount(count);
  return cards(page).getByRole('heading').allTextContents();
}

test.describe('US-03.08 Filtrar los objetos por distancia a un barrio', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/buscar');
  });

  // Criterio 1
  test('[CP-DIS-01] «Barrio» es una lista y «Distancia» tiene «Solo este barrio», 1, 3 y 5 km', async ({
    page,
  }) => {
    await waitForNeighborhoods(page);
    const neighborhood = neighborhoodSelect(page);
    await expect(neighborhood).toHaveJSProperty('tagName', 'SELECT');
    await expect(neighborhood.locator('option:checked')).toHaveText('Todos');
    for (const name of ['Sants', 'Les Corts', 'Gràcia', 'El Raval']) {
      await expect(neighborhood.locator('option', { hasText: name })).not.toHaveCount(0);
    }

    await expect(distanceSelect(page).locator('option')).toHaveText([
      'Solo este barrio',
      'Hasta 1 km',
      'Hasta 3 km',
      'Hasta 5 km',
    ]);
    await expect(distanceSelect(page).locator('option:checked')).toHaveText('Solo este barrio');
  });

  // Criterio 2
  test('[CP-DIS-02] al aplicar, solo salen los objetos dentro de esa distancia, del más cercano al más lejano', async ({
    page,
    request,
  }) => {
    await filterBy(page, 'Sants', 'Hasta 3 km');
    await expect(page).toHaveURL(/neighborhood=Sants&maxDistanceKm=3$/);

    const api = await searchFromApi(request, 'Sants', 3);
    // Lo que sale es lo de la API, en su orden.
    expect(await resultTitles(page, api.items.length)).toEqual(api.items.map(({ title }) => title));
    await expect(page.getByText(`${api.total} objetos encontrados`)).toBeVisible();
    // Todo a 3 km o menos y de menos a más; Les Corts (2,2 km) entra y Gràcia (4,5 km) no.
    const distances = api.items.map(({ distanceKm }) => distanceKm!);
    expect(distances.every((km) => km <= 3)).toBe(true);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(api.items.map(({ neighborhood }) => neighborhood)).toContain('Les Corts');
    expect(api.items.map(({ neighborhood }) => neighborhood)).not.toContain('Gràcia');

    // Con 5 km la primera página es la de la API y entra Gràcia, detrás de las de Les Corts.
    await filterBy(page, null, 'Hasta 5 km');
    const wider = await searchFromApi(request, 'Sants', 5);
    expect(await resultTitles(page, wider.items.length)).toEqual(
      wider.items.map(({ title }) => title),
    );
    const neighborhoods = (await allFromApi(request, 'Sants', 5)).map(
      ({ neighborhood }) => neighborhood,
    );
    expect(neighborhoods).toContain('Gràcia');
    expect(neighborhoods.lastIndexOf('Les Corts')).toBeLessThan(neighborhoods.indexOf('Gràcia'));
  });

  // Criterio 3
  test('[CP-DIS-03] cada tarjeta muestra a cuántos km está, y con «Solo este barrio» no', async ({
    page,
    request,
  }) => {
    await filterBy(page, 'Sants', 'Hasta 3 km');
    const api = await searchFromApi(request, 'Sants', 3);
    await expect(cards(page)).toHaveCount(api.items.length);
    for (const [index, item] of api.items.entries()) {
      await expect(cards(page).nth(index)).toContainText(distanceText(item));
    }
    await expect(cards(page).filter({ hasText: 'Les Corts · a 2,2 km' }).first()).toBeVisible();
    await expect(cards(page).filter({ hasText: 'Sants · en este barrio' }).first()).toBeVisible();

    // Solo este barrio: los de Sants, sin distancia.
    await filterBy(page, null, 'Solo este barrio');
    await expect(page).toHaveURL(/neighborhood=Sants$/);
    const own = await searchFromApi(request, 'Sants');
    await expect(cards(page)).toHaveCount(own.items.length);
    await expect(cards(page).filter({ hasText: /en este barrio|· a \d/ })).toHaveCount(0);
    expect(own.items.every(({ neighborhood }) => neighborhood === 'Sants')).toBe(true);
  });

  // Criterio 4 · Error: distancia sin barrio
  test('[CP-DIS-04] «Distancia» sin barrio muestra el error y no busca', async ({ page }) => {
    // Ninguna búsqueda con distancia llega a la API.
    const distanceSearches: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('maxDistanceKm=')) distanceSearches.push(request.url());
    });

    await filterBy(page, null, 'Hasta 3 km');

    await expect(filtersPanel(page).getByText(DISTANCE_ERROR, { exact: true })).toBeVisible();
    // El error va en «Barrio», que es lo que falta elegir.
    await expect(neighborhoodSelect(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(page).not.toHaveURL(/neighborhood=|maxDistanceKm=/);
    expect(distanceSearches).toEqual([]);

    // Al elegir barrio, se aplica y el error desaparece.
    await filterBy(page, 'Sants', 'Hasta 3 km');
    await expect(page).toHaveURL(/maxDistanceKm=3$/);
    await expect(page.getByText(DISTANCE_ERROR, { exact: true })).toHaveCount(0);
  });

  // Error: sin resultados
  test('[CP-DIS-05] sin nada a esa distancia sale el aviso de siempre de «Buscar»', async ({
    page,
    request,
  }) => {
    // Con un precio máximo que no cumple nada, no depende de lo que publiquen otros specs.
    const params = new URLSearchParams({
      neighborhood: 'El Raval',
      maxDistanceKm: '3',
      maxPrice: '0.01',
    });
    expect((await (await request.get(`${API_URL}/objetos?${params}`)).json()).total).toBe(0);
    await page.getByLabel('Precio máximo (€/día)').fill('0.01');

    await filterBy(page, 'El Raval', 'Hasta 3 km');

    await expect(
      page.getByRole('status').getByText('No hay objetos que cumplan estos filtros.'),
    ).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

  // Al terminar: «Limpiar filtros» quita también la distancia
  test('[CP-DIS-06] el filtro activo dice la distancia y «Limpiar filtros» la quita con el barrio', async ({
    page,
  }) => {
    await filterBy(page, 'Sants', 'Hasta 1 km');
    const chips = page
      .getByRole('list', { name: 'Filtros activos' })
      .getByRole('button', { name: /^Quitar filtro/ });
    await expect(chips).toHaveText(['Sants · hasta 1 km ✕']);

    await filtersPanel(page).getByRole('button', { name: 'Limpiar filtros' }).click();

    await expect(page).not.toHaveURL(/neighborhood=|maxDistanceKm=/);
    await expect(chips).toHaveCount(0);
    await expect(neighborhoodSelect(page).locator('option:checked')).toHaveText('Todos');
    await expect(distanceSelect(page).locator('option:checked')).toHaveText('Solo este barrio');
  });

  // Criterios 1 y 3: el filtro vive en la URL
  test('[CP-DIS-08] al abrir una URL con barrio y distancia, el panel y los resultados ya salen filtrados', async ({
    page,
    request,
  }) => {
    await page.goto('/buscar?neighborhood=Sants&maxDistanceKm=3');

    await waitForNeighborhoods(page);
    await expect(neighborhoodSelect(page).locator('option:checked')).toHaveText('Sants');
    await expect(distanceSelect(page).locator('option:checked')).toHaveText('Hasta 3 km');
    await expect(
      page
        .getByRole('list', { name: 'Filtros activos' })
        .getByRole('button', { name: /^Quitar filtro/ }),
    ).toHaveText(['Sants · hasta 3 km ✕']);
    const api = await searchFromApi(request, 'Sants', 3);
    expect(await resultTitles(page, api.items.length)).toEqual(api.items.map(({ title }) => title));
    await expect(cards(page).first()).toContainText(distanceText(api.items[0]));
  });

  test.describe('en el móvil (390 × 844)', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('[CP-DIS-07] con el panel abierto se filtra por distancia y la tarjeta se lee entera', async ({
      page,
    }) => {
      await page.getByRole('button', { name: /^Filtros/ }).click();
      await filterBy(page, 'Sants', 'Hasta 3 km');

      await expect(page.getByRole('button', { name: 'Filtros (1)' })).toBeVisible();
      const card = cards(page).filter({ hasText: 'Les Corts · a 2,2 km' }).first();
      await card.scrollIntoViewIfNeeded();
      await expect(card).toBeInViewport();
      const meta = card.getByText('Les Corts · a 2,2 km');
      // El texto cabe en la tarjeta y la página no se desplaza en horizontal.
      expect(await meta.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      ).toBe(false);
    });
  });
});
