// US-03.04 Ver los resultados de la búsqueda en un mapa (issue #59) · tests e2e de la tarea #703
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
//
// Un test por criterio de aceptación y por error (casos CP-MAP-01..08 de docs/testing.md).
// Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado.
//
// Datos: antes de los tests, vecino1 y vecino3 publican cuatro objetos (dos en Sants, uno en Les
// Corts, a 2,2 km, y uno en Gràcia, a 4,5 km) con una marca propia en el título, y los retiran al
// acabar. Todas las búsquedas van con esa marca en el texto, así que las cifras son solo las de estos
// cuatro, publiquen lo que publiquen los demás specs. Las teselas de OpenStreetMap se sustituyen por
// una imagen vacía: los tests no dependen de ese servidor.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const TILES = 'https://tile.openstreetmap.org/**';
const MAP_ERROR = 'No se ha podido cargar el mapa.';
const EMPTY_TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
// Centro de cada barrio (`backend/src/services/neighborhoods.ts`).
const CENTRES = {
  Sants: { lat: 41.375, lng: 2.135 },
  'Les Corts': { lat: 41.388, lng: 2.124 },
  Gràcia: { lat: 41.401, lng: 2.157 },
};

const MARK = `plano${Date.now().toString(36)}`;
const ITEMS = [
  {
    title: `Nevera ${MARK}`,
    owner: 'vecino1',
    neighborhood: 'Sants',
    category: 'Otros',
    price: 5,
  },
  {
    title: `Canoa ${MARK}`,
    owner: 'vecino3',
    neighborhood: 'Sants',
    category: 'Deporte',
    price: 30,
  },
  {
    title: `Carretilla ${MARK}`,
    owner: 'vecino3',
    neighborhood: 'Les Corts',
    category: 'Otros',
    price: 6,
  },
  {
    title: `Patines ${MARK}`,
    owner: 'vecino1',
    neighborhood: 'Gràcia',
    category: 'Deporte',
    price: 8,
  },
];
const [NEVERA, CANOA, CARRETILLA, PATINES] = ITEMS.map(({ title }) => title);
const ALL_PINS = ['Gràcia: 1 objeto', 'Les Corts: 1 objeto', 'Sants: 2 objetos'];

type Pin = { neighborhood: string; lat: number; lng: number; count: number };
type MapResponse = { pins: Pin[]; total: number; unmapped: number };

const published: { id: string; token: string }[] = [];

async function apiToken(request: APIRequestContext, user: string): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, {
    data: { email: `${user}@rentit.test`, password: PASSWORD },
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function mapFromApi(
  request: APIRequestContext,
  params: Record<string, string>,
): Promise<MapResponse> {
  const response = await request.get(`${API_URL}/objetos/mapa`, { params });
  expect(response.status()).toBe(200);
  return response.json();
}

// El mapa de «Buscar» con la marca en el texto y los filtros que se pidan.
async function openMap(page: Page, filters: Record<string, string> = {}) {
  await page.goto(`/buscar?${new URLSearchParams({ q: MARK, vista: 'mapa', ...filters })}`);
}

function view(page: Page, name: 'Lista' | 'Mapa') {
  return page.getByRole('group', { name: 'Vista' }).getByRole('button', { name, exact: true });
}

function pins(page: Page) {
  return page.locator('.leaflet-marker-icon');
}

function pin(page: Page, label: string) {
  return page.locator(`.leaflet-marker-icon[title="${label}"]`);
}

function neighborhoodButtons(page: Page) {
  return page.getByRole('group', { name: 'Barrios con resultados' }).getByRole('button');
}

function cards(page: Page) {
  return page.locator('.search-result-card');
}

async function cardTitles(page: Page): Promise<string[]> {
  return (await cards(page).getByRole('heading').allTextContents()).sort();
}

function total(count: number): string {
  return `${count} ${count === 1 ? 'objeto encontrado' : 'objetos encontrados'}`;
}

// El mapa tiene justo esos pins (con su número dentro) y sus botones debajo, y al pulsar «Lista»
// salen justo esos objetos.
async function expectMapAndList(page: Page, labels: string[], titles: string[]) {
  await expect(page.getByText(total(titles.length), { exact: true })).toBeVisible();
  await expect(pins(page)).toHaveCount(labels.length);
  for (const label of labels) {
    await expect(pin(page, label)).toHaveText(/: (\d+) /.exec(label)![1]);
  }
  await expect(neighborhoodButtons(page)).toHaveCount(labels.length);

  await view(page, 'Lista').click();
  await expect(page.getByText(total(titles.length), { exact: true })).toBeVisible();
  await expect(cards(page)).toHaveCount(titles.length);
  expect(await cardTitles(page)).toEqual([...titles].sort());
}

async function applyFilters(
  page: Page,
  filters: { category?: string; maxPrice?: string; neighborhood?: string; distance?: string },
) {
  const panel = page.getByRole('form', { name: 'Filtros' });
  if (filters.category) {
    await panel.getByLabel('Categoría').selectOption({ label: filters.category });
  }
  if (filters.maxPrice) await panel.getByLabel('Precio máximo (€/día)').fill(filters.maxPrice);
  if (filters.neighborhood) {
    await panel.getByLabel('Barrio').selectOption({ label: filters.neighborhood });
  }
  if (filters.distance) {
    await panel.getByLabel('Distancia').selectOption({ label: filters.distance });
  }
  // Los filtros se aplican solos (el precio, tras unos 300 ms): se espera a que lleguen a la URL.
  if (filters.category) await expect(page).toHaveURL(/categoryId=/);
  if (filters.maxPrice) await expect(page).toHaveURL(/maxPrice=/);
  if (filters.neighborhood) await expect(page).toHaveURL(/neighborhood=/);
  if (filters.distance) await expect(page).toHaveURL(/maxDistanceKm=/);
}

test.beforeAll(async ({ request }) => {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  for (const item of ITEMS) {
    const token = await apiToken(request, item.owner);
    const response = await request.post(`${API_URL}/objetos`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        title: item.title,
        description: 'Objeto de prueba del e2e del mapa.',
        categoryId: categories.find(({ name }) => name === item.category)?.id,
        dailyPrice: item.price,
        neighborhood: item.neighborhood,
        homeDelivery: false,
        pickupPointDelivery: true,
      },
    });
    expect(response.status(), await response.text()).toBe(201);
    published.push({ id: ((await response.json()) as { id: string }).id, token });
  }
});

test.afterAll(async ({ request }) => {
  for (const { id, token } of published.splice(0)) {
    const response = await request.post(`${API_URL}/objetos/${id}/retirar`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
});

test.describe('US-03.04 Ver los resultados de la búsqueda en un mapa', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(TILES, (route) =>
      route.fulfill({ contentType: 'image/png', body: EMPTY_TILE }),
    );
  });

  // Criterio 1
  test('[CP-MAP-01] desde la portada, «Mapa» muestra un pin por barrio con su número de objetos', async ({
    page,
  }) => {
    await page.goto('/');
    const search = page.getByRole('searchbox', { name: '¿Qué quieres alquilar?' });
    await search.fill(MARK);
    await search.press('Enter');
    await expect(cards(page)).toHaveCount(4);
    await expect(view(page, 'Lista')).toHaveAttribute('aria-pressed', 'true');

    await view(page, 'Mapa').click();

    await expect(page).toHaveURL(/vista=mapa/);
    await expect(view(page, 'Mapa')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(total(4), { exact: true })).toBeVisible();
    await expect(pins(page)).toHaveCount(3);
    await expect(pin(page, 'Sants: 2 objetos')).toHaveText('2');
    await expect(pin(page, 'Les Corts: 1 objeto')).toHaveText('1');
    await expect(pin(page, 'Gràcia: 1 objeto')).toHaveText('1');
    // De más a menos objetos y, si empatan, por nombre.
    await expect(neighborhoodButtons(page)).toHaveText([
      'Sants · 2',
      'Gràcia · 1',
      'Les Corts · 1',
    ]);
    await expect(page.locator('.search-map').getByText('OpenStreetMap')).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

  // Criterio 2
  test('[CP-MAP-02] al pulsar un pin salen las tarjetas de su barrio y se abre la ficha', async ({
    page,
  }) => {
    await openMap(page);

    await pin(page, 'Sants: 2 objetos').click();
    await expect(page.getByRole('heading', { name: 'Sants · 2 objetos' })).toBeVisible();
    await expect(cards(page)).toHaveCount(2);
    expect(await cardTitles(page)).toEqual([CANOA, NEVERA].sort());

    // Con el botón de la lista de barrios, lo mismo: cambian las tarjetas.
    await neighborhoodButtons(page).filter({ hasText: 'Les Corts' }).click();
    await expect(page.getByRole('heading', { name: 'Les Corts · 1 objeto' })).toBeVisible();
    await expect(cards(page).getByRole('heading')).toHaveText([CARRETILLA]);

    await cards(page).getByRole('link', { name: CARRETILLA }).click();
    await expect(page).toHaveURL(new RegExp(`/objetos/${published[2].id}$`));
    await expect(page.getByRole('heading', { level: 1, name: CARRETILLA })).toBeVisible();
  });

  // Criterio 3
  test('[CP-MAP-03] «Categoría», «Precio máximo» y «Barrio» se aplican igual y siguen al cambiar de vista', async ({
    page,
  }) => {
    await openMap(page);
    await expect(pins(page)).toHaveCount(3);

    // El precio se aplica desde el mapa y sigue en la lista.
    await applyFilters(page, { maxPrice: '10' });
    await expect(page).toHaveURL(/maxPrice=10/);
    await expectMapAndList(
      page,
      ['Sants: 1 objeto', 'Les Corts: 1 objeto', 'Gràcia: 1 objeto'],
      [NEVERA, CARRETILLA, PATINES],
    );

    // La categoría se añade desde la lista y sigue al volver al mapa.
    await applyFilters(page, { category: 'Deporte' });
    await expect(cards(page).getByRole('heading')).toHaveText([PATINES]);
    await view(page, 'Mapa').click();
    await expect(page).toHaveURL(/maxPrice=10/);
    await expect(page).toHaveURL(/categoryId=/);
    await expectMapAndList(page, ['Gràcia: 1 objeto'], [PATINES]);

    await openMap(page);
    await applyFilters(page, { neighborhood: 'Sants' });
    await expect(page).toHaveURL(/neighborhood=Sants/);
    await expectMapAndList(page, ['Sants: 2 objetos'], [NEVERA, CANOA]);
  });

  // Criterio 3 con la distancia (US-03.08, #667)
  test('[CP-MAP-04] con «Distancia», el mapa y la lista enseñan los mismos objetos', async ({
    page,
    request,
  }) => {
    await openMap(page);
    await expect(pins(page)).toHaveCount(3);

    await applyFilters(page, { neighborhood: 'Sants', distance: 'Hasta 3 km' });
    await expect(page).toHaveURL(/maxDistanceKm=3/);
    // Gràcia está a 4,5 km: no sale ni en el mapa ni en la lista.
    await expectMapAndList(
      page,
      ['Sants: 2 objetos', 'Les Corts: 1 objeto'],
      [NEVERA, CANOA, CARRETILLA],
    );

    await view(page, 'Mapa').click();
    await expect(view(page, 'Mapa')).toHaveAttribute('aria-pressed', 'true');
    await expect(pins(page)).toHaveCount(2);
    await applyFilters(page, { distance: 'Hasta 5 km' });
    await expect(page).toHaveURL(/maxDistanceKm=5/);
    await expectMapAndList(page, ALL_PINS, [NEVERA, CANOA, CARRETILLA, PATINES]);

    const api = await mapFromApi(request, {
      q: MARK,
      neighborhood: 'Sants',
      maxDistanceKm: '3',
    });
    expect(api.total).toBe(3);
    expect(api.pins.map(({ neighborhood }) => neighborhood)).toEqual(['Sants', 'Les Corts']);
  });

  // Criterio 4
  test('[CP-MAP-05] cada pin está en el centro del barrio, no donde diga el propietario', async ({
    page,
    request,
  }) => {
    // Los dos de Sants son de propietarios distintos y comparten un único pin.
    const api = await mapFromApi(request, { q: MARK });
    expect(api).toEqual({
      total: 4,
      unmapped: 0,
      pins: [
        { neighborhood: 'Sants', ...CENTRES.Sants, count: 2 },
        { neighborhood: 'Gràcia', ...CENTRES.Gràcia, count: 1 },
        { neighborhood: 'Les Corts', ...CENTRES['Les Corts'], count: 1 },
      ],
    });
    // Con un solo objeto, el pin sigue en el mismo punto.
    const one = await mapFromApi(request, { q: NEVERA });
    expect(one.pins).toEqual([{ neighborhood: 'Sants', ...CENTRES.Sants, count: 1 }]);

    // En la pantalla, Les Corts queda al noroeste de Sants, y Gràcia al noreste de Les Corts.
    await openMap(page);
    await expect(pins(page)).toHaveCount(3);
    const position = async (label: string) => (await pin(page, label).boundingBox())!;
    await expect(async () => {
      const sants = await position('Sants: 2 objetos');
      const corts = await position('Les Corts: 1 objeto');
      const gracia = await position('Gràcia: 1 objeto');
      expect(corts.x).toBeLessThan(sants.x);
      expect(corts.y).toBeLessThan(sants.y);
      expect(gracia.x).toBeGreaterThan(sants.x);
      expect(gracia.y).toBeLessThan(corts.y);
    }).toPass();
  });

  // Error: sin resultados
  test('[CP-MAP-06] sin resultados sale el aviso de la lista y el mapa sin pins', async ({
    page,
  }) => {
    await openMap(page, { maxPrice: '1' });
    const filtered = page
      .getByRole('status')
      .getByText('No hay objetos que cumplan estos filtros.');
    await expect(filtered).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(pins(page)).toHaveCount(0);
    await expect(neighborhoodButtons(page)).toHaveCount(0);
    await view(page, 'Lista').click();
    await expect(filtered).toBeVisible();

    // Sin filtros, el otro aviso de «Buscar».
    const nothing = `${MARK}nada`;
    await page.goto(`/buscar?q=${nothing}&vista=mapa`);
    const empty = page.getByText(`No hemos encontrado ningún objeto para «${nothing}».`);
    await expect(empty).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(pins(page)).toHaveCount(0);
    await view(page, 'Lista').click();
    await expect(empty).toBeVisible();
  });

  // Error: el mapa no carga
  test('[CP-MAP-07] si el mapa no carga, lo dice y se puede seguir con la lista', async ({
    page,
  }) => {
    const alert = page.getByRole('alert').filter({ hasText: MAP_ERROR });
    // Falla la API del mapa.
    await page.route('**/api/objetos/mapa*', (route) => route.fulfill({ status: 500, json: {} }));
    await openMap(page);
    await expect(alert).toBeVisible();
    await page.getByRole('button', { name: 'Ver la lista' }).click();
    await expect(page).not.toHaveURL(/vista=/);
    await expect(cards(page)).toHaveCount(4);
    await page.unroute('**/api/objetos/mapa*');

    // La API responde, pero no carga ninguna imagen del mapa.
    await page.unroute(TILES);
    await page.route(TILES, (route) => route.abort());
    await view(page, 'Mapa').click();
    await expect(alert).toBeVisible();
    await expect(page.locator('.leaflet-container')).toHaveCount(0);
    await view(page, 'Lista').click();
    await expect(cards(page)).toHaveCount(4);
  });

  test.describe('en el móvil (390 × 844)', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('[CP-MAP-08] el mapa cabe en la pantalla y al pulsar un pin se ven sus tarjetas', async ({
      page,
    }) => {
      const overflows = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
      await openMap(page);
      await expect(pins(page)).toHaveCount(3);
      expect(await overflows()).toBe(false);

      await pin(page, 'Sants: 2 objetos').click();
      const heading = page.getByRole('heading', { name: 'Sants · 2 objetos' });
      // El título del barrio recibe el foco, así que la página baja hasta las tarjetas.
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport();
      await expect(cards(page)).toHaveCount(2);
      expect(await overflows()).toBe(false);
    });
  });
});
