// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

/**
 * US-02.07 Ver mis objetos favoritos (issue #588) · tests e2e de la tarea #664
 * Un test por criterio de aceptación y por error (casos CP-MFA-01..06 de docs/testing.md).
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado. Del seed se usa:
 * - bruno tiene tres favoritos de ana: la «Escalera de aluminio de 3 peldaños», el «Cortacésped
 *   eléctrico» y la «Tienda de campaña para 4 personas», que está pausada. Con bruno solo se lee.
 * - vecino4 no usa favoritos en ningún otro e2e: antes de cada test se le vacían, y los tests que
 *   guardan o retiran algo lo deshacen al acabar.
 */
const API_URL = process.env.API_URL ?? "http://localhost:3000/api";
const PASSWORD = "Rentit2026";
const BRUNO = { email: "bruno@rentit.test", password: PASSWORD };
const VECINO = { email: "vecino4@rentit.test", password: PASSWORD };
const ANA = { email: "ana@rentit.test", password: PASSWORD };
const ADMIN = { email: "admin@rentit.test", password: PASSWORD };
type User = typeof BRUNO;
type Favorite = {
  id: string;
  title: string;
  status: "published" | "paused";
  savedAt: string;
};

const LADDER = "Escalera de aluminio de 3 peldaños";
const TENT = "Tienda de campaña para 4 personas";
const EMPTY_MESSAGE =
  "Todavía no tienes favoritos. Pulsa el corazón de un objeto para guardarlo aquí.";

async function login(page: Page, user: User) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(user.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByRole("link", { name: "Mi perfil" })).toBeVisible();
}

async function apiToken(
  request: APIRequestContext,
  user: User,
): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function favoritesFromApi(
  request: APIRequestContext,
  token: string,
): Promise<Favorite[]> {
  const response = await request.get(`${API_URL}/usuarios/me/favoritos`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  return (await response.json()).items;
}

async function setFavorite(
  request: APIRequestContext,
  token: string,
  itemId: string,
  saved: boolean,
) {
  const url = `${API_URL}/objetos/${itemId}/favorito`;
  const response = saved
    ? await request.put(url, { headers: auth(token) })
    : await request.delete(url, { headers: auth(token) });
  expect(response.status(), await response.text()).toBeLessThan(300);
}

async function findItemId(
  request: APIRequestContext,
  title: string,
): Promise<string> {
  const response = await request.get(`${API_URL}/objetos`, {
    params: { q: title },
  });
  const { items } = (await response.json()) as {
    items: { id: string; title: string }[];
  };
  const item = items.find((candidate) => candidate.title === title);
  expect(item, `«${title}» tiene que estar publicado en el seed`).toBeTruthy();
  return item!.id;
}

// Un objeto propio de ana, sin fotos, que solo usa este test y se retira al acabar. Precio alto y
// categoría «Otros» para no cruzarse con los filtros de otros e2e.
async function publishTestItem(
  request: APIRequestContext,
  title: string,
): Promise<string> {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(await apiToken(request, ANA)),
    data: {
      title,
      description: "Objeto de prueba para el e2e de «Mis favoritos».",
      categoryId: categories.find((category) => category.name === "Otros")?.id,
      dailyPrice: 95,
      neighborhood: "Gràcia",
      homeDelivery: false,
      riderDelivery: false,
      pickupPointDelivery: true,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()).id as string;
}

async function withdrawAsAdmin(request: APIRequestContext, itemId: string) {
  const response = await request.post(
    `${API_URL}/admin/objetos/${itemId}/retirar`,
    {
      headers: auth(await apiToken(request, ADMIN)),
      data: {
        reason: "other",
        details: "Limpieza del e2e de «Mis favoritos».",
      },
    },
  );
  expect(response.status(), await response.text()).toBeLessThan(300);
}

function cards(page: Page) {
  return page.locator(".item-card");
}

function card(page: Page, title: string) {
  return cards(page).filter({
    has: page.getByRole("heading", { name: title, exact: true }),
  });
}

async function cardTitles(page: Page, count: number): Promise<string[]> {
  await expect(cards(page)).toHaveCount(count);
  return cards(page).getByRole("heading").allTextContents();
}

let vecinoToken: string;

test.beforeEach(async ({ request }) => {
  vecinoToken = await apiToken(request, VECINO);
  // vecino4 empieza sin favoritos, aunque una ejecución anterior se cortara a medias.
  for (const { id } of await favoritesFromApi(request, vecinoToken)) {
    await setFavorite(request, vecinoToken, id, false);
  }
});

test.describe("US-02.07 Ver mis objetos favoritos", () => {
  // Criterio 1
  test("[CP-MFA-01] desde «Mi perfil», «Mis favoritos» lleva a la lista, del último guardado al primero", async ({
    page,
    request,
  }) => {
    await login(page, BRUNO);
    await page.getByRole("link", { name: "Mi perfil" }).click();
    await page
      .getByRole("main")
      .getByRole("link", { name: "Mis favoritos" })
      .click();

    await expect(page).toHaveURL(/\/favoritos$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Mis favoritos" }),
    ).toBeVisible();
    const api = await favoritesFromApi(request, await apiToken(request, BRUNO));
    expect(api.map(({ title }) => title)).toEqual(
      expect.arrayContaining([LADDER, TENT]),
    );
    const savedAt = api.map(({ savedAt }) => savedAt);
    expect(savedAt).toEqual([...savedAt].sort().reverse());
    expect(await cardTitles(page, api.length)).toEqual(
      api.map(({ title }) => title),
    );
  });

  // Criterio 2
  test("[CP-MFA-02] al pulsar un favorito se abre su ficha", async ({
    page,
  }) => {
    await login(page, BRUNO);
    await page.goto("/favoritos");

    await card(page, LADDER).getByRole("link", { name: LADDER }).click();

    await expect(page).toHaveURL(/\/objetos\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { level: 1, name: LADDER }),
    ).toBeVisible();
  });

  // Criterio 3
  test("[CP-MFA-03] al quitar el corazón, el objeto desaparece de la lista sin recargar", async ({
    page,
    request,
  }) => {
    const ladderId = await findItemId(request, LADDER);
    await setFavorite(request, vecinoToken, ladderId, true);
    try {
      await login(page, VECINO);
      await page.goto("/favoritos");
      await expect(card(page, LADDER)).toHaveCount(1);
      let reloaded = false;
      page.on("framenavigated", (frame) => {
        if (frame === page.mainFrame()) reloaded = true;
      });

      await card(page, LADDER)
        .getByRole("button", { name: "Quitar de favoritos" })
        .click();

      await expect(card(page, LADDER)).toHaveCount(0);
      await expect(
        page.getByRole("status").filter({ hasText: LADDER }),
      ).toHaveText(`Se ha quitado «${LADDER}» de tus favoritos.`);
      expect(reloaded).toBe(false);
      await expect
        .poll(async () =>
          (await favoritesFromApi(request, vecinoToken)).map(({ id }) => id),
        )
        .not.toContain(ladderId);
    } finally {
      await setFavorite(request, vecinoToken, ladderId, false);
    }
  });

  // Criterio 4 · Error: sin favoritos
  test("[CP-MFA-04] sin favoritos sale el aviso", async ({ page }) => {
    await login(page, VECINO);
    await page.goto("/favoritos");

    await expect(page.getByText(EMPTY_MESSAGE, { exact: true })).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Buscar objetos" }),
    ).toHaveAttribute("href", "/buscar");
  });

  // Criterio 4: pausados y retirados
  test("[CP-MFA-05] los pausados salen con «Pausado» y sin enlace, y los retirados no salen", async ({
    page,
    request,
  }) => {
    const title = `Objeto que se retira ${Date.now()}`;
    const itemId = await publishTestItem(request, title);
    let withdrawn = false;
    try {
      await setFavorite(request, vecinoToken, itemId, true);
      await withdrawAsAdmin(request, itemId);
      withdrawn = true;

      // vecino4: su único favorito está retirado, así que no le sale nada.
      expect(await favoritesFromApi(request, vecinoToken)).toEqual([]);
      await login(page, VECINO);
      await page.goto("/favoritos");
      await expect(
        page.getByText(EMPTY_MESSAGE, { exact: true }),
      ).toBeVisible();
      await expect(card(page, title)).toHaveCount(0);
    } finally {
      if (!withdrawn) await withdrawAsAdmin(request, itemId);
    }

    // bruno: la tienda de campaña, pausada, sale con «Pausado» y no se puede abrir.
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await login(page, BRUNO);
    await page.goto("/favoritos");
    const tent = card(page, TENT);
    await expect(tent.getByText("Pausado", { exact: true })).toBeVisible();
    await expect(tent.getByText("Ahora no se puede alquilar.")).toBeVisible();
    await expect(tent.getByRole("link", { name: TENT })).toHaveCount(0);
  });

  // Error: sin sesión
  test("[CP-MFA-06] sin sesión, «Mis favoritos» lleva al login y la API responde 401", async ({
    page,
    request,
  }) => {
    await page.goto("/favoritos");
    await expect(page).toHaveURL(/\/login/);

    expect(
      (await request.get(`${API_URL}/usuarios/me/favoritos`)).status(),
    ).toBe(401);
  });
});
