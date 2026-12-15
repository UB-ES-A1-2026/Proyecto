// Tarea #772: e2e de US-05.07. Generado con asistencia de IA – revisado por Alex, 14/12/2026
import {
  test,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from "@playwright/test";

/**
 * US-05.07 Recoger el objeto del armario con el código QR (issue #591) · tests e2e de la tarea #772
 * Casos CP-QRA-01..07 de docs/testing.md, escritos desde el contrato de Kai en #591, la API (#668)
 * y la web (#660).
 *
 * Datos del seed (backend/prisma/demoData.ts, #668), que solo usa este e2e: la «Mochila de trekking
 * de 40 litros» de ana, pagada por bruno, con entrega en el «Centre Cívic Cotxeres de Sants» y ya
 * dentro de la taquilla 1, sin código. Es el único alquiler del seed en ese punto.
 *
 * - Los casos van en orden. CP-QRA-06 abre la taquilla y gasta la mochila: va al final y sin
 *   reintentos. Para repetir el fichero, `npm run db:seed`; si no, el spec lo dice al empezar.
 * - El límite de intentos de la pantalla del armario va por IP y armario, y se guarda en la BD
 *   (`intento_armario`) durante 10 minutos. Con `trust proxy` = 1, la IP es la última de
 *   `X-Forwarded-For`, así que cada test escribe en el armario desde una IP inventada propia: los
 *   fallos de un test (o de una ejecución anterior) nunca bloquean a otro.
 * - El 429 (CP-QRA-05) se prueba en el armario de «Biblioteca Ignasi Iglésias - Can Fabra», que no
 *   abre ningún otro e2e (no en Poblenou, que es el de US-05.09).
 */
const API_URL = process.env.API_URL ?? "http://localhost:3000/api";
const PASSWORD = "Rentit2026";
const ANA = { email: "ana@rentit.test", password: PASSWORD };
const BRUNO = { email: "bruno@rentit.test", password: PASSWORD };
type User = typeof ANA;

const ITEM = "Mochila de trekking de 40 litros";
const POINT = "Centre Cívic Cotxeres de Sants";
const POINT_ADDRESS = "Carrer de Sants, 79";
const OTHER_POINT = "Biblioteca Ignasi Iglésias - Can Fabra";
const INVALID = "Este código no es válido.";
const TOO_MANY = "Demasiados intentos. Espera 10 minutos y vuelve a probar.";
const NOT_RENTER = "Solo el arrendatario puede ver el código del armario.";
const STILL_INSIDE = "El objeto está en el armario: ábrelo con tu código.";
// 8 caracteres sin 0, O, 1 ni I, enseñados como XXXX-XXXX
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const CODE_TTL_MS = 30 * 60 * 1000;
// Como en el seguimiento (US-05.02): lo que hace una persona le llega a la otra sin recargar
const LIVE_TIMEOUT = 10_000;

type LockerCode = {
  code: string;
  expiresAt: string;
  locker: {
    number: number;
    pickupPoint: { id: string; name: string; address: string };
  };
};
type LockerPoint = { id: string; name: string; address: string };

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
  return ((await response.json()) as { token: string }).token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Una IP inventada para cada test (red 10.x, que no es la de nadie)
function fakeIp(): string {
  const octet = () => Math.floor(Math.random() * 254) + 1;
  return `10.${octet()}.${octet()}.${octet()}`;
}

// Todo lo que la pantalla del armario pide a la API desde este contexto sale con esa IP, también
// lo de las pestañas que se abren desde él
async function kioskFromIp(context: BrowserContext, ip: string) {
  await context.route(`${API_URL}/armarios/**`, (route) =>
    route.continue({
      headers: { ...route.request().headers(), "x-forwarded-for": ip },
    }),
  );
}

async function openApi(
  request: APIRequestContext,
  pointId: string,
  code: string,
  ip: string,
) {
  return request.post(`${API_URL}/armarios/${pointId}/abrir`, {
    data: { code },
    headers: { "X-Forwarded-For": ip },
  });
}

async function lockerPoints(
  request: APIRequestContext,
): Promise<LockerPoint[]> {
  const response = await request.get(`${API_URL}/armarios`);
  expect(response.status()).toBe(200);
  return (await response.json()) as LockerPoint[];
}

async function pointId(
  request: APIRequestContext,
  name: string,
): Promise<string> {
  const point = (await lockerPoints(request)).find(
    (candidate) => candidate.name === name,
  );
  expect(point, `No está el punto ${name}`).toBeTruthy();
  return point!.id;
}

type Tracking = {
  status: string;
  reservationStatus: string;
  locker: { number: number; depositedAt: string | null } | null;
};

async function tracking(
  request: APIRequestContext,
  user: User,
): Promise<Tracking> {
  const response = await request.get(`${API_URL}/entregas/${reservationId}`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as Tracking;
}

async function openTracking(page: Page) {
  await page.goto(`/entregas/${reservationId}`);
  await expect(
    page.getByRole("heading", { level: 1, name: `Entrega de ${ITEM}` }),
  ).toBeVisible();
}

function pickUpBlock(page: Page) {
  return page.getByRole("region", { name: "Recoger del armario" });
}

function currentStep(page: Page) {
  return page.locator('.tracking-steps li[aria-current="step"]');
}

// Pulsa el botón del bloque y devuelve el código que ha generado la API
async function generateCode(page: Page, button: string): Promise<LockerCode> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate
          .url()
          .endsWith(`/entregas/${reservationId}/taquilla/codigo`) &&
        candidate.request().method() === "POST",
    ),
    pickUpBlock(page).getByRole("button", { name: button }).click(),
  ]);
  expect(response.status()).toBe(200);
  const generated = (await response.json()) as LockerCode;
  await expect(pickUpBlock(page).locator(".locker-code-text")).toHaveText(
    generated.code,
  );
  return generated;
}

function madridTime(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
  }).format(new Date(iso));
}

function codeField(page: Page) {
  return page.getByLabel("Código");
}

async function typeCode(page: Page, code: string) {
  await codeField(page).fill(code);
  await page.getByRole("button", { name: "Abrir taquilla" }).click();
}

let reservationId: string;
let lockerNumber: number;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(await apiToken(request, BRUNO)),
  });
  expect(response.status()).toBe(200);
  const { sent } = (await response.json()) as {
    sent: { id: string; status: string; item: { title: string } }[];
  };
  const backpack = sent.find((reservation) => reservation.item.title === ITEM);
  expect(
    backpack?.status,
    "La mochila de bruno tiene que estar pagada y dentro del armario: ejecuta `npm run db:seed` antes de repetir este spec",
  ).toBe("paid");
  reservationId = backpack!.id;
  const { locker } = await tracking(request, BRUNO);
  expect(
    locker?.depositedAt,
    "La mochila tiene que estar dentro del armario: `npm run db:seed`",
  ).toBeTruthy();
  lockerNumber = locker!.number;
});

test.describe("US-05.07 Recoger el objeto del armario con el código QR", () => {
  // Criterio 1: con el objeto dentro, el arrendatario ve dónde está y cómo sacarlo
  test("[CP-QRA-01] bruno ve «Recoger del armario» con la taquilla y el punto, sin «Ya tengo el objeto»", async ({
    page,
  }) => {
    await login(page, BRUNO);
    await page.goto("/mis-solicitudes");
    const card = page
      .getByRole("region", { name: "Enviadas" })
      .locator(".reservation-card")
      .filter({ hasText: ITEM });
    await card.getByRole("button", { name: new RegExp(ITEM) }).click();
    await card.getByRole("link", { name: "Ver entrega" }).click();
    await expect(page).toHaveURL(new RegExp(`/entregas/${reservationId}$`));

    const block = pickUpBlock(page);
    await expect(block).toContainText(
      `${ITEM} está en la taquilla ${lockerNumber} de ${POINT}.`,
    );
    await expect(block).toContainText(POINT_ADDRESS);
    await expect(block).toContainText(
      "Para abrirla, enseña el código QR o escribe el código en la pantalla del armario.",
    );
    await expect(
      block.getByRole("button", { name: "Mostrar el código" }),
    ).toBeEnabled();
    await expect(currentStep(page)).toContainText(
      `En el armario · taquilla ${lockerNumber}`,
    );
    await expect(
      page.getByRole("button", { name: "Ya tengo el objeto" }),
    ).toHaveCount(0);
  });

  // Criterio 2: el código (QR y escrito) con su hora de caducidad; solo para el arrendatario
  test("[CP-QRA-02] «Mostrar el código» enseña el QR, el código XXXX-XXXX y hasta qué hora vale; ana recibe 403", async ({
    page,
    request,
  }) => {
    await login(page, BRUNO);
    await openTracking(page);
    const before = Date.now();
    const generated = await generateCode(page, "Mostrar el código");

    expect(generated.code).toMatch(CODE_PATTERN);
    const ttl = Date.parse(generated.expiresAt) - before;
    expect(ttl).toBeGreaterThan(CODE_TTL_MS - 60_000);
    expect(ttl).toBeLessThanOrEqual(CODE_TTL_MS + 60_000);
    expect(generated.locker.number).toBe(lockerNumber);
    expect(generated.locker.pickupPoint.name).toBe(POINT);

    const block = pickUpBlock(page);
    await expect(
      block.getByRole("img", {
        name: `Código QR para abrir la taquilla ${lockerNumber}`,
      }),
    ).toBeVisible();
    await expect(block).toContainText(
      `Válido hasta las ${madridTime(generated.expiresAt)}. Escríbelo en la pantalla del armario o enséñale el QR.`,
    );
    await expect(block).toContainText(
      "Si sales de esta página, tendrás que pedir otro.",
    );
    // El QR lleva la URL de la pantalla del armario con el código; el enlace, lo mismo
    await expect(
      block.getByRole("link", { name: "Ir a la pantalla del armario" }),
    ).toHaveAttribute(
      "href",
      `/armario/${generated.locker.pickupPoint.id}?codigo=${generated.code.replace("-", "")}`,
    );

    // La propietaria no puede pedirlo (ni sin sesión)
    const owner = await request.post(
      `${API_URL}/entregas/${reservationId}/taquilla/codigo`,
      {
        headers: auth(await apiToken(request, ANA)),
      },
    );
    expect(owner.status()).toBe(403);
    expect(await owner.json()).toEqual({ error: NOT_RENTER });
    const anonymous = await request.post(
      `${API_URL}/entregas/${reservationId}/taquilla/codigo`,
    );
    expect(anonymous.status()).toBe(401);
  });

  // Criterio 3: un código nuevo invalida el anterior; el QR solo rellena el campo, no abre
  test("[CP-QRA-03] «Pedir otro código» sustituye al anterior, que ya no abre la taquilla", async ({
    page,
    request,
  }) => {
    await kioskFromIp(page.context(), fakeIp());
    await login(page, BRUNO);
    await openTracking(page);
    const first = await generateCode(page, "Mostrar el código");
    const second = await generateCode(page, "Pedir otro código");
    expect(second.code).not.toBe(first.code);

    // «Ir a la pantalla del armario» abre otra pestaña con el código escrito, sin abrir
    const [kiosk] = await Promise.all([
      page.context().waitForEvent("page"),
      pickUpBlock(page)
        .getByRole("link", { name: "Ir a la pantalla del armario" })
        .click(),
    ]);
    await expect(
      kiosk.getByRole("heading", { level: 1, name: `Armario de ${POINT}` }),
    ).toBeVisible();
    await expect(codeField(kiosk)).toHaveValue(second.code);
    await expect(kiosk.getByText(/Taquilla \d abierta/)).toHaveCount(0);

    // El primero ya no vale: el mismo 400 de siempre, y el campo conserva lo escrito
    await typeCode(kiosk, first.code);
    await expect(kiosk.getByRole("alert")).toHaveText(INVALID);
    await expect(codeField(kiosk)).toHaveValue(first.code);
    expect((await tracking(request, BRUNO)).reservationStatus).toBe("paid");
  });

  // Criterio 4: la pantalla del armario (pública) y sus errores
  test("[CP-QRA-04] la pantalla del armario lista los puntos y avisa con el código vacío, inventado o un armario que no existe", async ({
    page,
    request,
  }) => {
    await kioskFromIp(page.context(), fakeIp());
    const points = await lockerPoints(request);
    await page.goto("/armario");
    await expect(
      page.getByRole("heading", { level: 1, name: "Elige el armario" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Mi perfil" })).toHaveCount(0);
    const items = page.locator(".kiosk-points li");
    await expect(items).toHaveCount(points.length);
    for (const point of points) {
      await expect(items.filter({ hasText: point.name })).toContainText(
        `${point.name} · ${point.address}`,
      );
    }

    await page.getByRole("link", { name: POINT, exact: true }).click();
    const id = await pointId(request, POINT);
    await expect(page).toHaveURL(new RegExp(`/armario/${id}$`));
    await expect(
      page.getByRole("heading", { level: 1, name: `Armario de ${POINT}` }),
    ).toBeVisible();
    await expect(page.getByText(POINT_ADDRESS, { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "Escribe o pega el código de 8 caracteres que ves en la app.",
      ),
    ).toBeVisible();

    // Vacío: avisa sin llamar a la API
    let calls = 0;
    page.on("request", (sent) => {
      if (sent.url().endsWith("/abrir")) calls += 1;
    });
    await page.getByRole("button", { name: "Abrir taquilla" }).click();
    await expect(page.getByRole("alert")).toHaveText("Escribe el código.");
    expect(calls).toBe(0);

    // Inventado (con un formato válido)
    await typeCode(page, "ZZZZ-ZZZZ");
    await expect(page.getByRole("alert")).toHaveText(INVALID);
    expect(calls).toBe(1);

    // Un armario que no existe
    const missing = "00000000-0000-4000-8000-000000000000";
    const response = await openApi(request, missing, "ZZZZZZZZ", fakeIp());
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: "Este armario no existe." });
    await page.goto(`/armario/${missing}`);
    await expect(page.getByRole("alert")).toHaveText("Este armario no existe.");
  });

  // Criterio 5: 5 fallos desde la misma IP en ese armario la frenan 10 minutos, solo a ella
  test("[CP-QRA-05] tras 5 códigos equivocados, esa IP recibe «Demasiados intentos» en ese armario", async ({
    page,
    request,
  }) => {
    const id = await pointId(request, OTHER_POINT);
    const blocked = fakeIp();
    for (let attempt = 1; attempt <= 5; attempt++) {
      const failed = await openApi(request, id, "ZZZZ-ZZZZ", blocked);
      expect(failed.status(), `intento ${attempt}`).toBe(400);
      expect(await failed.json()).toEqual({ error: INVALID, field: "code" });
    }
    const sixth = await openApi(request, id, "ZZZZ-ZZZZ", blocked);
    expect(sixth.status()).toBe(429);
    expect(await sixth.json()).toEqual({ error: TOO_MANY });

    // Otra IP en el mismo armario sigue pudiendo probar
    const other = await openApi(request, id, "ZZZZ-ZZZZ", fakeIp());
    expect(other.status()).toBe(400);

    // En la pantalla, desde la IP frenada
    await kioskFromIp(page.context(), blocked);
    await page.goto(`/armario/${id}`);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: `Armario de ${OTHER_POINT}`,
      }),
    ).toBeVisible();
    await typeCode(page, "ZZZZ-ZZZZ");
    await expect(page.getByRole("alert")).toHaveText(TOO_MANY);
  });

  // Con el objeto dentro no hay «Ya tengo el objeto», tampoco por la API (antes de abrirla)
  test("[CP-QRA-07] «Ya tengo el objeto» por la API con el objeto dentro da 409", async ({
    request,
  }) => {
    const response = await request.post(
      `${API_URL}/entregas/${reservationId}/recibida`,
      {
        headers: auth(await apiToken(request, BRUNO)),
      },
    );
    expect(response.status()).toBe(409);
    expect(await response.json()).toEqual({ error: STILL_INSIDE });
    const state = await tracking(request, BRUNO);
    expect(state.reservationStatus).toBe("paid");
    expect(state.locker?.depositedAt).toBeTruthy();
  });

  // Gasta la mochila: al final y sin reintentos
  test.describe("abrir la taquilla (sin reintentos)", () => {
    test.describe.configure({ retries: 0 });

    // Criterios 6 y «Al terminar»: abre, la entrega pasa a «En curso» y la propietaria lo sabe
    test("[CP-QRA-06] el código bueno, en minúsculas y con espacios, abre la taquilla y la entrega pasa a «En curso»", async ({
      page,
      browser,
      request,
    }) => {
      await login(page, BRUNO);
      await openTracking(page);
      const generated = await generateCode(page, "Mostrar el código");

      // La pantalla del armario es otra máquina: sin sesión
      const kioskContext = await browser.newContext();
      await kioskFromIp(kioskContext, fakeIp());
      const kiosk = await kioskContext.newPage();
      const id = generated.locker.pickupPoint.id;
      await kiosk.goto(`/armario/${id}`);
      await typeCode(kiosk, generated.code.toLowerCase().replace("-", " "));

      await expect(
        kiosk.getByRole("heading", {
          level: 1,
          name: `Taquilla ${lockerNumber} abierta`,
        }),
      ).toBeVisible();
      await expect(
        kiosk.getByText("Recoge el objeto y cierra la puerta."),
      ).toBeVisible();
      await expect(kiosk.getByText(`Armario de ${POINT}`)).toBeVisible();

      // bruno lo ve sin recargar
      await expect(pickUpBlock(page)).toHaveCount(0, { timeout: LIVE_TIMEOUT });
      await expect(currentStep(page)).toContainText("En curso");
      await expect(
        page.getByText(/^Ya tienes el objeto\. Devuélvelo el /),
      ).toBeVisible();
      const state = await tracking(request, BRUNO);
      expect(state.status).toBe("delivered");
      expect(state.reservationStatus).toBe("in_progress");
      expect(state.locker).toBeNull();

      // ana tiene el aviso
      const notices = await request.get(`${API_URL}/notificaciones`, {
        headers: auth(await apiToken(request, ANA)),
      });
      expect(notices.status()).toBe(200);
      const { notifications } = (await notices.json()) as {
        notifications: { reservationId: string; message: string }[];
      };
      expect(notifications).toContainEqual(
        expect.objectContaining({
          reservationId,
          message: `bruno ya tiene tu ${ITEM}`,
        }),
      );

      // «Terminar» deja la pantalla lista para la siguiente persona, y el código ya no vale
      await kiosk.getByRole("button", { name: "Terminar" }).click();
      await expect(kiosk).toHaveURL(new RegExp(`/armario/${id}$`));
      await expect(codeField(kiosk)).toHaveValue("");
      await typeCode(kiosk, generated.code);
      await expect(kiosk.getByRole("alert")).toHaveText(INVALID);
      await kioskContext.close();
    });
  });
});
