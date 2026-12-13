// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import {
  test,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

/**
 * US-04.08 Ver primero las solicitudes que tengo que responder (issue #534) · tests e2e de la tarea #539
 * Un test por criterio de aceptación. Necesita el frontend y el backend en marcha y `npm run db:seed`
 * ejecutado (solo para las categorías y el usuario admin).
 *
 * Datos: cada test crea por la API un propietario nuevo con un objeto por solicitud y un arrendatario
 * nuevo por solicitud (POST /auth/register), en fechas de dentro de 3 a 4 años. Así los números
 * y el orden de «Recibidas» son deterministas y el seed no se toca. Los objetos se retiran al acabar.
 */
const API_URL = process.env.API_URL ?? "http://localhost:3000/api";
const PASSWORD = "Rentit2026";
const ADMIN = { email: "admin@rentit.test", password: PASSWORD };
type Credentials = { email: string; password: string };
type Account = Credentials & { username: string; token: string };

const usedDates = new Set<string>();

// Una fecha aleatoria, de dentro de 3 a 4 años
function futureDate(): string {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const date = new Date();
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() + 1100 + Math.floor(Math.random() * 365));
    const iso = date.toISOString().slice(0, 10);
    if (!usedDates.has(iso)) {
      usedDates.add(iso);
      return iso;
    }
  }
  throw new Error("No se pudo generar una fecha única para la solicitud.");
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function login(page: Page, user: Credentials) {
  await page.goto("/login");
  await page.evaluate(() => window.localStorage.clear());
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(user.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByRole("link", { name: "Mi perfil" })).toBeVisible();
}

// Cuenta nueva con datos únicos
async function newAccount(request: APIRequestContext): Promise<Account> {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = {
    username: `pend_${id}`,
    email: `pend${id}@rentit.test`,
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
  return { ...user, token: (await session.json()).token };
}

// El propietario publica un objeto propio sin fotos (el id que devuelve se retira al acabar)
async function publishItem(
  request: APIRequestContext,
  owner: Account,
  title: string,
): Promise<string> {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(owner.token),
    data: {
      title,
      description:
        "Objeto de prueba para el e2e de las solicitudes pendientes primero.",
      categoryId: categories.find((category) => category.name === "Otros")?.id,
      dailyPrice: 95,
      neighborhood: "Sants",
      homeDelivery: false,
      riderDelivery: false,
      pickupPointDelivery: true,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()).id as string;
}

// El arrendatario pide el objeto (con la tarjeta simulada); devuelve el id de la solicitud
async function requestItem(
  request: APIRequestContext,
  renter: Account,
  itemId: string,
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const date = futureDate();
    const options = await request.get(`${API_URL}/objetos/${itemId}/entrega`, {
      headers: auth(renter.token),
      params: { startDate: date },
    });
    expect(options.status()).toBe(200);
    const { pickupPoints } = (await options.json()) as {
      pickupPoints: { id: string }[];
    };
    const created = await request.post(`${API_URL}/reservas`, {
      headers: auth(renter.token),
      data: {
        itemId,
        startDate: date,
        endDate: date,
        deliveryMode: "pickup_point",
        pickupPointId: pickupPoints[0].id,
        confirmationTokenId: "ctoken_simulado",
      },
    });
    if (created.status() === 201) return (await created.json()).id;
    expect([400, 409], `Crear la solicitud: ${await created.text()}`).toContain(
      created.status(),
    );
  }
  throw new Error(`No se pudo pedir el objeto ${itemId}`);
}

async function ownerDecides(
  request: APIRequestContext,
  owner: Account,
  action: "aceptar" | "rechazar",
  reservationId: string,
) {
  const response = await request.post(
    `${API_URL}/reservas/${reservationId}/${action}`,
    {
      headers: auth(owner.token),
    },
  );
  expect(response.status(), `${action}: ${await response.text()}`).toBe(200);
}

async function withdrawAsAdmin(request: APIRequestContext, itemIds: string[]) {
  const session = await request.post(`${API_URL}/auth/login`, { data: ADMIN });
  const { token } = await session.json();
  for (const itemId of itemIds) {
    await request.post(`${API_URL}/admin/objetos/${itemId}/retirar`, {
      headers: auth(token),
      data: {
        reason: "other",
        details: "Limpieza del e2e de pendientes primero.",
      },
    });
  }
}

// Un propietario nuevo con un objeto por solicitud; cada arrendatario nuevo pide el suyo, en orden
type Scenario = {
  owner: Account;
  titles: string[];
  itemIds: string[];
  reservationIds: string[];
};

async function scenario(
  request: APIRequestContext,
  count: number,
): Promise<Scenario> {
  const owner = await newAccount(request);
  const suffix = Date.now();
  const titles: string[] = [];
  const itemIds: string[] = [];
  const reservationIds: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const title = `Objeto ${String.fromCharCode(65 + index)} pendientes ${suffix}`;
    const itemId = await publishItem(request, owner, title);
    const renter = await newAccount(request);
    reservationIds.push(await requestItem(request, renter, itemId));
    titles.push(title);
    itemIds.push(itemId);
  }
  return { owner, titles, itemIds, reservationIds };
}

async function openReceived(page: Page, owner: Account) {
  await login(page, owner);
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Mis solicitudes" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Mis solicitudes" }),
  ).toBeVisible();
  return page.getByRole("region", { name: "Recibidas" });
}

// Las filas de «Recibidas»
function rows(received: Locator) {
  return received.locator("button[aria-pressed], button[aria-expanded]");
}

// Las filas, en el orden en que salen. Espera a que la lista esté pintada: leer los textos de golpe
// podía dar una lista vacía (#653).
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai
async function expectOrder(received: Locator, titles: string[]) {
  await expect(rows(received)).toHaveCount(titles.length);
  await expect(rows(received)).toContainText(titles);
}

test.describe("US-04.08 Ver primero las solicitudes que tengo que responder", () => {
  test.use({ reducedMotion: "reduce" });

  // Criterio 1 y criterio 2 (plural)
  test("las pendientes salen primero, la que caduca antes arriba, con el aviso en plural", async ({
    page,
    request,
  }) => {
    const { owner, titles, itemIds } = await scenario(request, 2);

    try {
      const received = await openReceived(page, owner);

      // A se pidió antes que B: caduca antes y sale la primera
      await expect(
        received.getByText("Tienes 2 solicitudes por responder."),
      ).toBeVisible();
      await expectOrder(received, titles);
    } finally {
      await withdrawAsAdmin(request, itemIds);
    }
  });

  // Criterio 2 (singular) y criterio 3
  test("con una pendiente, el aviso va en singular y después van las activas y las terminadas", async ({
    page,
    request,
  }) => {
    // Se piden A, B y C, por este orden. B se acepta (con la tarjeta simulada queda «Pagada», activa)
    // y C se rechaza (terminada).
    const { owner, titles, itemIds, reservationIds } = await scenario(
      request,
      3,
    );
    try {
      await ownerDecides(request, owner, "aceptar", reservationIds[1]);
      await ownerDecides(request, owner, "rechazar", reservationIds[2]);

      const received = await openReceived(page, owner);

      await expect(
        received.getByText("Tienes 1 solicitud por responder."),
      ).toBeVisible();
      // Sin ordenar, la más reciente (C) saldría la primera: pendiente, activa, terminada
      await expectOrder(received, titles);
      await expect(rows(received).nth(0)).toHaveText(/Pendiente$/);
      await expect(rows(received).nth(1)).toHaveText(/Pagada$/);
      await expect(rows(received).nth(2)).toHaveText(/Rechazada$/);
    } finally {
      await withdrawAsAdmin(request, itemIds);
    }
  });

  // Criterio 2 (sin pendientes)
  test("sin pendientes no sale el aviso", async ({ page, request }) => {
    const { owner, titles, itemIds, reservationIds } = await scenario(
      request,
      1,
    );
    try {
      await ownerDecides(request, owner, "rechazar", reservationIds[0]);

      const received = await openReceived(page, owner);

      await expectOrder(received, titles);
      await expect(page.getByText(/por responder/)).toHaveCount(0);
    } finally {
      await withdrawAsAdmin(request, itemIds);
    }
  });

  // Criterio 4
  test("«Enviadas» no cambia: no lleva aviso y sigue mostrando lo pedido", async ({
    page,
    request,
  }) => {
    const owner = await newAccount(request);
    const title = `Objeto enviado pendientes ${Date.now()}`;
    const itemId = await publishItem(request, owner, title);
    const renter = await newAccount(request);
    await requestItem(request, renter, itemId);

    try {
      await login(page, renter);
      await page
        .getByRole("navigation", { name: "Principal" })
        .getByRole("link", { name: "Mis solicitudes" })
        .click();
      const sent = page.getByRole("region", { name: "Enviadas" });
      await expect(
        sent.getByRole("button", { name: new RegExp(title) }),
      ).toHaveText(/Pendiente$/);
      await expect(page.getByText(/por responder/)).toHaveCount(0);
      await expect(
        page.getByRole("region", { name: "Recibidas" }),
      ).toContainText("Todavía no has recibido solicitudes.");
    } finally {
      await withdrawAsAdmin(request, [itemId]);
    }
  });
});
