// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import {
  test,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

/**
 * US-02.05 Elegir en qué franjas acepto entregas por rider (issue #54) · tests e2e de la tarea #638
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado.
 *
 * Los objetos de prueba se publican pausados y en Sarrià: así no cambian los recuentos de los e2e de
 * buscar, filtrar y distancia, y el spec se puede repetir sin volver a cargar el seed.
 */
const API_URL = process.env.API_URL ?? "http://localhost:3000/api";
const PASSWORD = "Rentit2026";
const ANA = { email: "ana@rentit.test", password: PASSWORD };
type User = typeof ANA;

const ALL_SLOTS = [
  "09:00-11:00",
  "11:00-13:00",
  "13:00-15:00",
  "15:00-17:00",
  "17:00-19:00",
  "19:00-21:00",
];
const SLOTS_LABEL = "Franjas en que puedes entregar";
const NO_SLOT_ERROR = "Elige al menos una franja de entrega.";
const ADDRESS = "Carrer Major de Sarrià, 50, 1º 2ª";
// Objeto de ana del seed con «Entrega por rider»: existe desde antes de la historia y ningún e2e
// cambia su entrega.
const SEED_ITEM = "Taladro percutor Bosch";

type ItemFromApi = { id: string; title: string; riderSlots: string[] };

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

function uniqueTitle(): string {
  return `Objeto franjas e2e ${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

// Publica por la API un objeto pausado de ana con rider y esas franjas.
async function createItem(
  request: APIRequestContext,
  token: string,
  title: string,
  riderSlots: string[],
): Promise<string> {
  const response = await request.post(`${API_URL}/objetos`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      title,
      description: "Objeto de prueba para las franjas de entrega por rider.",
      categoryId: await categoryId(request, "Herramientas y bricolaje"),
      dailyPrice: 7.5,
      deposit: 20,
      neighborhood: "Sarrià",
      address: ADDRESS,
      homeDelivery: false,
      riderDelivery: true,
      pickupPointDelivery: false,
      riderSlots,
      status: "paused",
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).id;
}

async function categoryId(
  request: APIRequestContext,
  name: string,
): Promise<string> {
  const response = await request.get(`${API_URL}/categorias`);
  expect(response.status()).toBe(200);
  const body = await response.json();
  const categories: { id: string; name: string }[] = Array.isArray(body)
    ? body
    : body.categories;
  const category = categories.find((candidate) => candidate.name === name);
  if (!category) throw new Error(`No existe la categoría «${name}».`);
  return category.id;
}

async function myItem(
  request: APIRequestContext,
  token: string,
  title: string,
): Promise<ItemFromApi> {
  const response = await request.get(`${API_URL}/usuarios/me/objetos`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  const items: ItemFromApi[] = Array.isArray(body) ? body : body.items;
  const item = items.find((candidate) => candidate.title === title);
  if (!item) throw new Error(`«${title}» no está en «Mis objetos».`);
  return item;
}

async function fillNewItem(page: Page, title: string) {
  await page.goto("/objetos/nuevo");
  await expect(
    page.getByRole("heading", { level: 1, name: "Publicar un objeto" }),
  ).toBeVisible();
  await page.getByLabel("Nombre").fill(title);
  await page
    .getByLabel("Descripción")
    .fill("Objeto de prueba para las franjas de entrega por rider.");
  await page
    .getByLabel("Categoría")
    .selectOption({ label: "Herramientas y bricolaje" });
  await page.getByLabel("Precio por día (€)").fill("7,50");
  await page.getByLabel("Fianza (€)").fill("20");
  await page.getByLabel("Barrio").selectOption("Sarrià");
  await page
    .getByRole("radio", { name: "Pausado (no aparece en las búsquedas)" })
    .check();
}

function riderCheckbox(scope: Page | Locator) {
  return scope.getByRole("checkbox", { name: "Entrega por rider" });
}

function slotsGroup(scope: Page | Locator) {
  return scope.getByRole("group", { name: SLOTS_LABEL });
}

function slot(scope: Page | Locator, value: string) {
  return slotsGroup(scope).getByRole("checkbox", { name: value, exact: true });
}

async function checkedSlots(scope: Page | Locator): Promise<string[]> {
  const checked: string[] = [];
  for (const value of ALL_SLOTS) {
    if (await slot(scope, value).isChecked()) checked.push(value);
  }
  return checked;
}

async function expectSlots(scope: Page | Locator, expected: string[]) {
  for (const value of ALL_SLOTS) {
    if (expected.includes(value))
      await expect(slot(scope, value)).toBeChecked();
    else await expect(slot(scope, value)).not.toBeChecked();
  }
}

// Deja marcadas solo esas franjas, en el orden en que se dan.
async function chooseSlots(scope: Page | Locator, wanted: string[]) {
  for (const value of ALL_SLOTS) {
    if (!wanted.includes(value)) await slot(scope, value).uncheck();
  }
  for (const value of wanted) await slot(scope, value).check();
}

async function openEditDialog(page: Page, title: string) {
  await page.goto("/mis-objetos");
  await page.getByRole("button", { name: `Editar ${title}` }).click();
  const dialog = page.getByRole("dialog", { name: "Editar objeto" });
  await expect(dialog).toBeVisible();
  return dialog;
}

function riderLine(page: Page, text: string) {
  return page
    .getByRole("listitem")
    .filter({ hasText: `Entrega por rider: ${text}` });
}

test.describe("US-02.05 Elegir en qué franjas acepto entregas por rider", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, ANA);
  });

  // Criterio 1
  test("[CP-FRA-01] al marcar «Entrega por rider» salen las seis franjas marcadas", async ({
    page,
  }) => {
    await fillNewItem(page, uniqueTitle());
    await expect(slotsGroup(page)).toHaveCount(0);

    await riderCheckbox(page).check();

    await expect(slotsGroup(page)).toBeVisible();
    await expect(slotsGroup(page).getByRole("checkbox")).toHaveCount(6);
    await expectSlots(page, ALL_SLOTS);

    // Al quitar el rider se esconden; al volver a marcarlo, salen como estaban.
    await slot(page, "13:00-15:00").uncheck();
    await riderCheckbox(page).uncheck();
    await expect(slotsGroup(page)).toHaveCount(0);
    await riderCheckbox(page).check();
    await expectSlots(
      page,
      ALL_SLOTS.filter((value) => value !== "13:00-15:00"),
    );
  });

  // Criterio 2, al publicar
  test("[CP-FRA-02] publicar sin franjas muestra el error y no envía nada", async ({
    page,
  }) => {
    await fillNewItem(page, uniqueTitle());
    await riderCheckbox(page).check();
    await page.getByLabel("Dirección", { exact: true }).fill(ADDRESS);
    await chooseSlots(page, []);
    const posts: string[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().includes("/api/objetos")
      ) {
        posts.push(request.url());
      }
    });

    await page.getByRole("button", { name: "Publicar" }).click();

    await expect(
      slotsGroup(page).getByText(NO_SLOT_ERROR, { exact: true }),
    ).toBeVisible();
    await expect(slot(page, "09:00-11:00")).toBeFocused();
    await expect(page).toHaveURL("/objetos/nuevo");
    expect(posts).toEqual([]);
  });

  // Criterio 3, al publicar
  test("[CP-FRA-03] al publicar, la ficha muestra las franjas elegidas", async ({
    page,
    request,
  }) => {
    const title = uniqueTitle();
    await fillNewItem(page, title);
    await riderCheckbox(page).check();
    await page.getByLabel("Dirección", { exact: true }).fill(ADDRESS);
    await chooseSlots(page, ["19:00-21:00", "09:00-11:00", "17:00-19:00"]);

    await page.getByRole("button", { name: "Publicar" }).click();

    await expect(page).toHaveURL(/\/objetos\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { level: 1, name: title }),
    ).toBeVisible();
    await expect(
      riderLine(page, "de 09:00 a 11:00 y de 17:00 a 21:00"),
    ).toBeVisible();
    const item = await myItem(request, await apiToken(request, ANA), title);
    expect(item.riderSlots).toEqual([
      "09:00-11:00",
      "17:00-19:00",
      "19:00-21:00",
    ]);
  });

  // Criterio 3, al editar
  test("[CP-FRA-04] «Editar» enseña las franjas guardadas y al guardar cambian en la ficha", async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, ANA);
    const title = uniqueTitle();
    const id = await createItem(request, token, title, [
      "09:00-11:00",
      "17:00-19:00",
      "19:00-21:00",
    ]);

    const dialog = await openEditDialog(page, title);
    await expect(riderCheckbox(dialog)).toBeChecked();
    await expectSlots(dialog, ["09:00-11:00", "17:00-19:00", "19:00-21:00"]);
    await slot(dialog, "11:00-13:00").check();
    await dialog.getByRole("button", { name: "Guardar" }).click();

    await expect(dialog).toBeHidden();
    expect((await myItem(request, token, title)).riderSlots).toEqual([
      "09:00-11:00",
      "11:00-13:00",
      "17:00-19:00",
      "19:00-21:00",
    ]);
    await page.goto(`/objetos/${id}`);
    await expect(
      riderLine(page, "de 09:00 a 13:00 y de 17:00 a 21:00"),
    ).toBeVisible();
  });

  // Criterio 2, al editar
  test("[CP-FRA-05] guardar sin franjas muestra el error y no cambia nada", async ({
    page,
    request,
  }) => {
    const token = await apiToken(request, ANA);
    const title = uniqueTitle();
    await createItem(request, token, title, ["15:00-17:00"]);
    const patches: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "PATCH") patches.push(request.url());
    });

    const dialog = await openEditDialog(page, title);
    await chooseSlots(dialog, []);
    await dialog.getByRole("button", { name: "Guardar" }).click();

    await expect(
      slotsGroup(dialog).getByText(NO_SLOT_ERROR, { exact: true }),
    ).toBeVisible();
    await expect(dialog).toBeVisible();
    expect(patches).toEqual([]);
    expect((await myItem(request, token, title)).riderSlots).toEqual([
      "15:00-17:00",
    ]);
  });

  // Criterio 4
  test("[CP-FRA-06] un objeto de antes de la historia acepta las seis franjas", async ({
    page,
    request,
  }) => {
    const item = await myItem(request, await apiToken(request, ANA), SEED_ITEM);
    expect(item.riderSlots).toEqual(ALL_SLOTS);

    await page.goto(`/objetos/${item.id}`);
    await expect(riderLine(page, "de 09:00 a 21:00")).toBeVisible();

    const dialog = await openEditDialog(page, SEED_ITEM);
    await expectSlots(dialog, ALL_SLOTS);
    expect(await checkedSlots(dialog)).toEqual(ALL_SLOTS);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toBeHidden();
  });
});
