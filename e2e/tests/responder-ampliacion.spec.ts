// Tarea #783: e2e de US-04.10 (casos CP-RAM-01..06). Generado con asistencia de IA – revisado por Alex, 14/12/2026
/**
 * US-04.10 Aceptar o rechazar una ampliación del alquiler (issue #590) · tests e2e de la tarea #783
 * Un test por criterio y por error (casos CP-RAM-01..06 de docs/testing.md).
 *
 * Datos (seed, #781): bruno tiene en curso tres alquileres de ana con una ampliación pendiente
 * (DEMO_EXTENSIONS en backend/prisma/demoData.ts), que ningún otro e2e usa:
 * - «Cámara réflex Canon EOS» (12 €/día), hasta el +3 por 24,00 €: la acepta CP-RAM-02.
 * - «Juego de mesa y sillas plegables» (8 €/día), hasta el +2: la rechaza CP-RAM-03.
 * - «Consola Nintendo Switch con dos mandos», con el alquiler ya acabado: caduca al leer (CP-RAM-04).
 * Las fechas esperadas salen de la API, no de cifras fijas. El seed no guarda referencia de pasarela,
 * así que aceptar o rechazar no llama a Stripe: el fallo del cobro (502) se simula en la interfaz.
 */
import {
  test,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

const API_URL = process.env.API_URL ?? "http://localhost:3000/api";
const PASSWORD = "Rentit2026";
const ANA = { email: "ana@rentit.test", password: PASSWORD };
const BRUNO = { email: "bruno@rentit.test", password: PASSWORD };
type Credentials = typeof ANA;

const CAMERA = "Cámara réflex Canon EOS";
const GAMES = "Juego de mesa y sillas plegables";
const CONSOLE = "Consola Nintendo Switch con dos mandos";
const ACCEPTED_MESSAGE =
  "Has aceptado la ampliación. Se ha cobrado el importe.";
const REJECTED_MESSAGE =
  "Has rechazado la ampliación. Se ha liberado el importe bloqueado.";
const CHARGE_ERROR =
  "No se ha podido cobrar la ampliación. Inténtalo de nuevo.";
const NOT_OWNER =
  "Solo el propietario del objeto puede responder a esta ampliación.";
const NOTHING_PENDING = "No hay ninguna ampliación pendiente en este alquiler.";

type Extension = {
  previousEndDate: string;
  newEndDate: string;
  amount: string;
  status: "pending" | "accepted" | "rejected" | "expired";
};
type Reservation = {
  id: string;
  status: string;
  endDate: string;
  item: { title: string };
  extension: Extension | null;
};
type Notice = {
  type: string;
  message: string;
  link: string;
  reservationId: string;
};
type Payment = {
  kind: "rental" | "extension";
  id: string;
  reservationId: string;
  item: { title: string };
  endDate: string;
  totalAmount: string;
};

const longDate = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const euros = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
});

// «2026-12-16» → «16 de diciembre de 2026»
function long(date: string): string {
  return longDate.format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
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

async function apiToken(
  request: APIRequestContext,
  user: Credentials,
): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function reservations(request: APIRequestContext, user: Credentials) {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as {
    sent: Reservation[];
    received: Reservation[];
  };
}

// El alquiler en curso de un objeto de ana, visto por ella («received») o por bruno («sent»).
async function rental(
  request: APIRequestContext,
  user: Credentials,
  section: "sent" | "received",
  title: string,
): Promise<Reservation> {
  const found = (await reservations(request, user))[section].find(
    (candidate) =>
      candidate.item.title === title && candidate.status === "in_progress",
  );
  expect(
    found,
    `Alquiler en curso de «${title}»: ejecuta \`npm run db:seed\``,
  ).toBeTruthy();
  return found as Reservation;
}

async function notices(
  request: APIRequestContext,
  user: Credentials,
): Promise<Notice[]> {
  const response = await request.get(`${API_URL}/notificaciones`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { notifications: Notice[] }).notifications;
}

async function payments(
  request: APIRequestContext,
  user: Credentials,
): Promise<Payment[]> {
  const response = await request.get(`${API_URL}/usuarios/me/pagos`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as Payment[];
}

function card(
  page: Page,
  section: "Enviadas" | "Recibidas",
  title: string,
): Locator {
  return page
    .getByRole("region", { name: section })
    .locator(".reservation-card")
    .filter({
      has: page.locator(".reservation-card-title", { hasText: title }),
    });
}

// Abre «Recibidas» con la tarjeta del objeto desplegada, como la deja el enlace de la campana.
async function openReceived(
  page: Page,
  reservation: Reservation,
): Promise<Locator> {
  await page.goto(
    `/mis-solicitudes?pestana=recibidas&solicitud=${reservation.id}`,
  );
  const opened = card(page, "Recibidas", reservation.item.title);
  await expect(opened).toBeVisible();
  return opened;
}

function post(
  request: APIRequestContext,
  reservationId: string,
  action: "aceptar" | "rechazar",
  token: string | null,
) {
  return request.post(
    `${API_URL}/reservas/${reservationId}/ampliacion/${action}`,
    {
      headers: token ? auth(token) : {},
    },
  );
}

// CP-RAM-02 y CP-RAM-03 cambian el seed: no se pueden repetir sin volver a cargarlo, y un reintento
// de Playwright daría 409. Los tests van en orden y sin reintentos; el CI siembra la BD en cada
// ejecución, así que si falla por otra causa basta con relanzar el job (en local, `npm run db:seed`).
// Mismo criterio que pedir-mas-dias.spec.ts (US-04.06).
test.describe.configure({ mode: "serial", retries: 0 });

test.describe("US-04.10 Aceptar o rechazar una ampliación del alquiler", () => {
  // Criterio 1
  test("[CP-RAM-01] desde la campana, la ampliación pendiente sale en «Recibidas» con los dos botones", async ({
    page,
    request,
  }) => {
    const camera = await rental(request, ANA, "received", CAMERA);
    const extension = camera.extension!;
    expect(extension.status).toBe("pending");
    expect(extension.amount).toBe("24.00");

    await login(page, ANA);
    // La campana solo enseña los avisos más recientes: con toda la suite, los de otros specs
    // empujan fuera el del seed. Si sigue ahí se entra pulsándolo; si no, se abre su enlace
    // (el mismo que lleva el aviso: «Recibidas» con la solicitud abierta).
    const notice = (await notices(request, ANA)).find(
      (candidate) =>
        candidate.type === "extension_requested" &&
        candidate.reservationId === camera.id,
    );
    const url = `/mis-solicitudes?pestana=recibidas&solicitud=${camera.id}`;
    if (notice) {
      expect(notice.message).toBe(
        `bruno quiere quedarse ${CAMERA} hasta el ${long(extension.newEndDate)}`,
      );
      expect(notice.link).toBe(url);
      await page.getByRole("button", { name: /^Notificaciones/ }).click();
      await page
        .getByRole("region", { name: "Notificaciones" })
        .getByRole("link", {
          name: new RegExp(`bruno quiere quedarse ${CAMERA} hasta el`),
        })
        .click();
    } else {
      await page.goto(url);
    }

    await expect(page).toHaveURL(new RegExp(`${url.replace("?", "\\?")}$`));
    const opened = card(page, "Recibidas", CAMERA);
    await expect(opened).toContainText("Ampliación pendiente");
    await expect(
      opened.getByText(
        `bruno pide quedárselo hasta el ${long(extension.newEndDate)} · ${euros.format(24)} más`,
      ),
    ).toBeVisible();
    await expect(
      opened.getByRole("button", { name: "Aceptar ampliación" }),
    ).toBeVisible();
    await expect(
      opened.getByRole("button", { name: "Rechazar ampliación" }),
    ).toBeVisible();
  });

  // Error: el cobro falla. Antes de aceptar de verdad, para que la ampliación siga pendiente.
  test("[CP-RAM-05] si el cobro falla, sale el error y la ampliación sigue pendiente", async ({
    page,
    request,
  }) => {
    const camera = await rental(request, ANA, "received", CAMERA);
    await login(page, ANA);
    await page.route("**/api/reservas/*/ampliacion/aceptar", (route) =>
      route.fulfill({ status: 502, json: { error: CHARGE_ERROR } }),
    );
    const opened = await openReceived(page, camera);

    await opened.getByRole("button", { name: "Aceptar ampliación" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sí, aceptar" })
      .click();

    await expect(opened.getByRole("alert")).toHaveText(CHARGE_ERROR);
    await expect(
      opened.getByRole("button", { name: "Aceptar ampliación" }),
    ).toBeVisible();
    await expect(
      opened.getByRole("button", { name: "Rechazar ampliación" }),
    ).toBeVisible();
    expect(
      (await rental(request, ANA, "received", CAMERA)).extension!.status,
    ).toBe("pending");
  });

  // Criterio 2
  test("[CP-RAM-02] al aceptar se cobra, cambian las fechas y bruno lo ve en avisos y pagos", async ({
    page,
    request,
    browser,
  }) => {
    const camera = await rental(request, ANA, "received", CAMERA);
    const { newEndDate } = camera.extension!;
    await login(page, ANA);
    const opened = await openReceived(page, camera);

    await opened.getByRole("button", { name: "Aceptar ampliación" }).click();
    const dialog = page.getByRole("dialog", {
      name: "¿Aceptar la ampliación?",
    });
    await expect(dialog).toContainText(
      `bruno se quedará ${CAMERA} hasta el ${long(newEndDate)} y se le cobrarán ${euros.format(24)}.`,
    );
    await dialog.getByRole("button", { name: "Sí, aceptar" }).click();

    await expect(opened.getByRole("status")).toHaveText(ACCEPTED_MESSAGE);
    await expect(opened).toContainText(long(newEndDate));
    await expect(
      opened.getByRole("button", { name: "Aceptar ampliación" }),
    ).toHaveCount(0);

    // Lo que ve bruno, por la API
    const renterView = await rental(request, BRUNO, "sent", CAMERA);
    expect(renterView.endDate.slice(0, 10)).toBe(newEndDate.slice(0, 10));
    expect(renterView.extension!.status).toBe("accepted");
    expect(
      (await notices(request, BRUNO)).map((notice) => notice.message),
    ).toContain(
      `ana ha aceptado que te quedes ${CAMERA} hasta el ${long(newEndDate)}`,
    );
    const charge = (await payments(request, BRUNO)).find(
      (payment) =>
        payment.kind === "extension" && payment.reservationId === camera.id,
    );
    expect(charge, "entrada de la ampliación en «Mis pagos»").toBeTruthy();
    expect(charge!.totalAmount).toBe("24.00");

    // ...y en la pantalla de «Mis pagos» de bruno
    const brunoContext = await browser.newContext();
    const brunoPage = await brunoContext.newPage();
    await login(brunoPage, BRUNO);
    await brunoPage.goto("/mis-pagos");
    const entry = brunoPage
      .locator(".payment-card")
      .filter({ has: brunoPage.locator(`a[href$="solicitud=${camera.id}"]`) })
      .filter({ hasText: "Ampliación" });
    await expect(entry).toHaveCount(1);
    await expect(entry).toContainText(`Total${euros.format(24)}`);
    await expect(entry).toContainText("Días de más");
    await brunoContext.close();
  });

  // Criterio 3
  test("[CP-RAM-03] al rechazar se libera, la fecha no cambia y bruno recibe el aviso", async ({
    page,
    request,
  }) => {
    const games = await rental(request, ANA, "received", GAMES);
    await login(page, ANA);
    const opened = await openReceived(page, games);

    await opened.getByRole("button", { name: "Rechazar ampliación" }).click();
    const dialog = page.getByRole("dialog", {
      name: "¿Rechazar la ampliación?",
    });
    await expect(dialog).toContainText(
      `tendrá que devolverlo el ${long(games.endDate)}`,
    );
    await dialog.getByRole("button", { name: "Sí, rechazar" }).click();

    await expect(opened.getByRole("status")).toHaveText(REJECTED_MESSAGE);
    await expect(
      opened.getByRole("button", { name: "Rechazar ampliación" }),
    ).toHaveCount(0);

    const renterView = await rental(request, BRUNO, "sent", GAMES);
    expect(renterView.endDate).toBe(games.endDate);
    expect(renterView.extension!.status).toBe("rejected");
    expect(
      (await notices(request, BRUNO)).map((notice) => notice.message),
    ).toContain(`ana no puede ampliar el alquiler de ${GAMES}`);
    // Rechazada: no se cobró nada, no sale en «Mis pagos»
    expect(
      (await payments(request, BRUNO)).filter(
        (payment) =>
          payment.kind === "extension" && payment.reservationId === games.id,
      ),
    ).toHaveLength(0);
  });

  // Criterio 4
  test("[CP-RAM-04] si el alquiler termina sin respuesta, la ampliación caduca y no se puede responder", async ({
    page,
    request,
    browser,
  }) => {
    const consoleRental = await rental(request, ANA, "received", CONSOLE);
    await login(page, ANA);
    const opened = await openReceived(page, consoleRental);
    await expect(
      opened.getByRole("button", { name: "Aceptar ampliación" }),
    ).toHaveCount(0);
    await expect(
      opened.getByRole("button", { name: "Rechazar ampliación" }),
    ).toHaveCount(0);

    const renterView = await rental(request, BRUNO, "sent", CONSOLE);
    expect(renterView.extension!.status).toBe("expired");

    const brunoContext = await browser.newContext();
    const brunoPage = await brunoContext.newPage();
    await login(brunoPage, BRUNO);
    await brunoPage.goto(
      `/mis-solicitudes?pestana=enviadas&solicitud=${renterView.id}`,
    );
    await expect(card(brunoPage, "Enviadas", CONSOLE)).toContainText(
      `ana no respondió a tiempo a la ampliación hasta el ${long(renterView.extension!.newEndDate)}. Hemos liberado el importe.`,
    );
    await brunoContext.close();
  });

  // Errores: solo el propietario y una sola respuesta
  test("[CP-RAM-06] sin sesión 401, el arrendatario 403 y una ampliación ya respondida 409", async ({
    request,
  }) => {
    const camera = await rental(request, ANA, "received", CAMERA);
    expect(camera.extension!.status).toBe("accepted");

    expect((await post(request, camera.id, "aceptar", null)).status()).toBe(
      401,
    );
    expect((await post(request, camera.id, "rechazar", null)).status()).toBe(
      401,
    );

    const brunoToken = await apiToken(request, BRUNO);
    for (const action of ["aceptar", "rechazar"] as const) {
      const forbidden = await post(request, camera.id, action, brunoToken);
      expect(forbidden.status()).toBe(403);
      expect(((await forbidden.json()) as { error: string }).error).toBe(
        NOT_OWNER,
      );
    }

    const again = await post(
      request,
      camera.id,
      "aceptar",
      await apiToken(request, ANA),
    );
    expect(again.status()).toBe(409);
    expect(((await again.json()) as { error: string }).error).toBe(
      NOTHING_PENDING,
    );
  });
});
