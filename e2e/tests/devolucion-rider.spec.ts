// US-10.05 Hacer la devolución de un objeto como rider (issue #734) · tests e2e de la tarea #777
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai, 14/12/2026
//
// Datos del seed: la «Freidora de aire de 5 litros» (DEV_RETURN_RESERVATION en backend/prisma/demoData.ts),
// un alquiler en curso con rider y sin vuelta, con propietario y arrendatario propios (vuelta_dueno y
// vuelta_inquilino) y creado solo para este spec: el último caso la finaliza y así no toca la raclette de
// ana y bruno, que usa devolver-con-rider.spec.ts, ni las cifras de otros specs. El spec empieza
// pidiendo la vuelta como el arrendatario por la API y los casos van en orden. El rider es una cuenta
// nueva aceptada por el admin: ni dani (tiene seis entregas en el seed que miran `entregas-hechas` y
// `ganancias`) ni oscar (`entregas-hechas` espera que no tenga ninguna entrega hecha). Las vueltas no
// piden fotos, así que no hace falta S3. «Aceptar» con 409 (otro rider se adelanta, el arrendatario
// cancela) se simula: ya no queda ninguna vuelta real.
import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const OWNER = { email: 'vuelta.dueno@rentit.test', password: PASSWORD };
const RENTER = { email: 'vuelta.inquilino@rentit.test', password: PASSWORD };
const OWNER_NAME = 'vuelta_dueno';
type User = typeof OWNER;

const ITEM = 'Freidora de aire de 5 litros';
// La dirección del arrendatario: de donde el rider recoge el objeto
const PICKUP_ADDRESS = 'Carrer de Floridablanca, 77, 2º 3ª';
const RETURN_RIDER_ACCEPTED =
  'Un rider ya ha aceptado la devolución: la marcará él al entregar el objeto.';
const WRONG_CODE = 'El código no es correcto. Te quedan 4 intentos.';
const ALREADY_TAKEN = 'Ya asignado a otro rider.';
const NO_LONGER_NEEDED = 'El arrendatario ya no necesita esta devolución.';

// Por debajo de 1360 px «Trabajos» es una lista de tarjetas, cada una con su «Aceptar»
test.use({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Madrid' });

// El spec deja el alquiler «Finalizado»: un reintento no encontraría el alquiler en curso. El CI
// siembra la BD en cada ejecución; en local, repetirlo exige volver a cargar el seed.
test.describe.configure({ mode: 'serial', retries: 0 });

let reservationId: string;
let rider: User;
let ownerCode: string;

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function login(page: Page, user: User) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

// Una página con su propia sesión, para ver a dos personas a la vez
async function pageAs(browser: Browser, user: User): Promise<Page> {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 1280, height: 900 },
    timezoneId: 'Europe/Madrid',
  });
  const page = await context.newPage();
  await login(page, user);
  return page;
}

async function apiToken(request: APIRequestContext, user: User): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

// Un rider nuevo y aceptado por el admin, sin ninguna entrega
async function newRider(request: APIRequestContext): Promise<User> {
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const user = { email: `devrid${id}@rentit.test`, password: PASSWORD };
  const username = `devrid_${id}`;
  const registered = await request.post(`${API_URL}/riders`, {
    data: {
      ...user,
      username,
      phone: '612345678',
      zone: 'Sants',
      vehicle: 'bike',
      days: ['monday'],
      slots: ['morning'],
      acceptedTerms: true,
    },
  });
  expect(registered.status(), await registered.text()).toBe(201);

  const headers = auth(await apiToken(request, ADMIN));
  const list = await request.get(`${API_URL}/admin/riders`, { headers });
  expect(list.status()).toBe(200);
  const applications = (await list.json()) as { id: string; user: { username: string } }[];
  const application = applications.find((entry) => entry.user.username === username);
  expect(application, `No está la solicitud de ${username}`).toBeTruthy();
  const accepted = await request.post(`${API_URL}/admin/riders/${application!.id}/aceptar`, {
    headers,
  });
  expect(accepted.status(), await accepted.text()).toBeLessThan(300);
  return user;
}

type Tracking = {
  reservationStatus?: string;
  returnTrip: { status: string; code: string | null; mine?: boolean } | null;
};

async function tracking(request: APIRequestContext, user: User): Promise<Tracking> {
  const response = await request.get(`${API_URL}/entregas/${reservationId}`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return response.json();
}

type ApiJob = {
  id: string;
  leg: 'outbound' | 'return';
  slot: string;
  fee: string | null;
  pickupNeighborhood: string;
  deliveryNeighborhood: string | null;
  pickupAddress?: string | null;
  deliveryAddress?: string | null;
};

async function returnJob(
  request: APIRequestContext,
  user: User,
  list: 'trabajos' | 'trabajos/mios' | 'trabajos/hechos',
): Promise<ApiJob | undefined> {
  const response = await request.get(`${API_URL}/${list}`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  const { jobs } = (await response.json()) as { jobs: ApiJob[] };
  return jobs.find((job) => job.id === reservationId && job.leg === 'return');
}

function formatCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

// La tarjeta de la vuelta del alquiler, en la lista que esté abierta
function jobCard(page: Page): Locator {
  return page.getByRole('listitem').filter({ hasText: ITEM });
}

function availableTab(page: Page): Locator {
  return page
    .getByRole('navigation', { name: 'Trabajos' })
    .getByRole('link', { name: /^Disponibles/ });
}

async function openJobs(page: Page) {
  await page.goto('/trabajos');
  await expect(page.getByRole('heading', { level: 1, name: 'Trabajos' })).toBeVisible();
  await expect(availableTab(page)).toHaveText(/^Disponibles \(\d+\)$/);
}

async function openTracking(page: Page) {
  await page.goto(`/entregas/${reservationId}`);
  await expect(page.getByRole('heading', { level: 1, name: `Entrega de ${ITEM}` })).toBeVisible();
}

function tripBlock(page: Page): Locator {
  return page.getByRole('region', { name: 'Devolución con rider' });
}

test.beforeAll(async ({ request }) => {
  const sent = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(await apiToken(request, RENTER)),
  });
  expect(sent.status()).toBe(200);
  const { sent: reservations } = (await sent.json()) as {
    sent: { id: string; status: string; item: { title: string } }[];
  };
  const rental = reservations.find((reservation) => reservation.item.title === ITEM);
  expect(
    rental?.status,
    'El alquiler de la freidora tiene que estar «En curso»: ejecuta `npm run db:seed` antes de repetir este spec',
  ).toBe('in_progress');
  reservationId = rental!.id;

  rider = await newRider(request);

  // Sin vuelta: si la dejó pendiente un intento anterior (de este spec o del de US-05.10), se cancela
  const headers = auth(await apiToken(request, RENTER));
  const before = await tracking(request, RENTER);
  if (before.returnTrip) {
    expect(before.returnTrip.status, 'La vuelta ya tiene rider: vuelve a cargar el seed').toBe(
      'pending',
    );
    const cancelled = await request.delete(`${API_URL}/entregas/${reservationId}/vuelta`, {
      headers,
    });
    expect(cancelled.status()).toBe(200);
  }
  // El spec empieza con la vuelta pedida por el arrendatario
  const requested = await request.post(`${API_URL}/entregas/${reservationId}/vuelta`, { headers });
  expect(requested.status(), await requested.text()).toBe(201);

  // El código de la vuelta lo ve solo la propietaria
  const code = (await tracking(request, OWNER)).returnTrip?.code;
  expect(code).toMatch(/^\d{6}$/);
  ownerCode = code as string;
});

test.describe('US-10.05 Hacer la devolución de un objeto como rider', () => {
  // Criterio: el rider ve el trabajo como «Devolución», sin direcciones; la propietaria, su código
  test('[CP-DVR-05] el rider ve la tarjeta «Devolución» sin direcciones y la propietaria ve el código', async ({
    page,
    browser,
    request,
  }) => {
    const job = await returnJob(request, rider, 'trabajos');
    expect(job, 'La vuelta pedida tiene que salir en «Disponibles»').toBeTruthy();
    expect(job).toMatchObject({ slot: 'asap', fee: expect.stringMatching(/^\d+\.\d{2}$/) });
    expect(job).not.toHaveProperty('pickupAddress');
    expect(job).not.toHaveProperty('deliveryAddress');

    await login(page, rider);
    await openJobs(page);
    const card = jobCard(page);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('Devolución');
    await expect(card).toContainText(`Recogida ${job!.pickupNeighborhood}`);
    await expect(card).toContainText(`Entrega ${job!.deliveryNeighborhood}`);
    await expect(card).toContainText('Lo antes posible');
    await expect(card).toContainText(/Tarifa\s\d+,\d{2}\s€/);
    await expect(card).not.toContainText(PICKUP_ADDRESS);
    await expect(card.getByRole('button', { name: `Aceptar ${ITEM}` })).toBeEnabled();

    // el propietario ve el código en el seguimiento; el rider aún no lo necesita
    const owner = await pageAs(browser, OWNER);
    try {
      await openTracking(owner);
      await expect(tripBlock(owner)).toContainText('Buscando rider');
      await expect(tripBlock(owner)).toContainText(
        `Tu código de devolución: ${formatCode(ownerCode)}.`,
      );
      await expect(owner.getByRole('button', { name: 'Generar un código nuevo' })).toBeVisible();
    } finally {
      await owner.context().close();
    }
  });

  // Aceptar: con las direcciones en «Mis trabajos»; el arrendatario ya no puede marcarla él
  test('[CP-DVR-06] al aceptar, «Mis trabajos» enseña las direcciones y el arrendatario ya no ve «He devuelto el objeto»', async ({
    page,
    browser,
    request,
  }) => {
    await login(page, rider);
    await openJobs(page);
    await jobCard(page)
      .getByRole('button', { name: `Aceptar ${ITEM}` })
      .click();
    await expect(
      page.getByRole('status').filter({
        hasText: `Has aceptado «${ITEM}». Lo tienes en Mis trabajos, con las direcciones.`,
      }),
    ).toBeVisible();
    await expect(jobCard(page)).toHaveCount(0);

    await page
      .getByRole('navigation', { name: 'Trabajos' })
      .getByRole('link', { name: /^Mis trabajos/ })
      .click();
    await expect(page).toHaveURL(/\/trabajos\/mios$/);
    const mine = await returnJob(request, rider, 'trabajos/mios');
    expect(mine?.pickupAddress).toBe(PICKUP_ADDRESS);
    expect(mine?.deliveryAddress).toBeTruthy();
    const card = jobCard(page);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('Devolución');
    await expect(card).toContainText(PICKUP_ADDRESS);
    await expect(card).toContainText(mine!.deliveryAddress as string);
    await expect(card.getByRole('link', { name: 'Ver seguimiento' })).toBeVisible();

    // el arrendatario ve la vuelta asignada y ya no puede marcarla él
    const renter = await pageAs(browser, RENTER);
    try {
      await openTracking(renter);
      await expect(tripBlock(renter)).toContainText('Asignada');
      await expect(renter.getByRole('button', { name: 'He devuelto el objeto' })).toHaveCount(0);
      await expect(renter.getByRole('button', { name: 'Ya no necesito rider' })).toHaveCount(0);
    } finally {
      await renter.context().close();
    }
    const returned = await request.post(`${API_URL}/entregas/${reservationId}/devuelta`, {
      headers: auth(await apiToken(request, RENTER)),
    });
    expect(returned.status()).toBe(409);
    expect((await returned.json()).error).toBe(RETURN_RIDER_ACCEPTED);
    expect((await tracking(request, RENTER)).reservationStatus).toBe('in_progress');
  });

  // Error: código incorrecto. Para escribir el código hay que llegar a «En camino»: los dos primeros
  // pasos se marcan aquí, en orden, y el último queda para el caso siguiente.
  test('[CP-DVR-07] con un código incorrecto sale «El código no es correcto. Te quedan 4 intentos.»', async ({
    page,
  }) => {
    await login(page, rider);
    await openTracking(page);
    const trip = tripBlock(page);
    await expect(trip).toContainText('Asignada');
    // Aún no se pide el código: solo el siguiente paso
    await expect(page.getByLabel('Código de devolución')).toHaveCount(0);
    await expect(trip.getByRole('button', { name: 'Marcar como Devuelta' })).toHaveCount(0);

    await trip.getByRole('button', { name: 'Marcar como Recogida' }).click();
    await expect(trip.getByRole('button', { name: 'Marcar como En camino' })).toBeVisible();
    await trip.getByRole('button', { name: 'Marcar como En camino' }).click();
    await expect(trip.getByRole('button', { name: 'Marcar como Devuelta' })).toBeVisible();
    await expect(trip.getByText(`Pídeselo al propietario (${OWNER_NAME}).`)).toBeVisible();

    const wrong = ownerCode === '000000' ? '111111' : '000000';
    await page.getByLabel('Código de devolución').fill(wrong);
    await trip.getByRole('button', { name: 'Marcar como Devuelta' }).click();
    await expect(page.getByText(WRONG_CODE)).toBeVisible();
    // Sigue en «En camino»: ni finaliza ni avanza
    await expect(trip.getByRole('button', { name: 'Marcar como Devuelta' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Objeto devuelto correctamente' })).toHaveCount(
      0,
    );
  });

  // Entregar con el código del propietario: la vuelta termina y el alquiler finaliza
  test('[CP-DVR-08] con el código del propietario, Devuelta: «Objeto devuelto correctamente» y los dos ven «Alquiler finalizado.»', async ({
    page,
    browser,
    request,
  }) => {
    // Recogida y En camino ya están marcadas (CP-DVR-07): el seguimiento las enseña en orden
    const before = await tracking(request, rider);
    expect(before.returnTrip).toMatchObject({ status: 'on_the_way', mine: true });

    await login(page, rider);
    await openTracking(page);
    await page.getByLabel('Código de devolución').fill(ownerCode);
    await tripBlock(page).getByRole('button', { name: 'Marcar como Devuelta' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Objeto devuelto correctamente' }),
    ).toBeVisible();
    await expect(page.getByText(`${ITEM} · devuelto a ${OWNER_NAME}`)).toBeVisible();
    await page.getByRole('link', { name: 'Volver a mis trabajos' }).click();
    await expect(page).toHaveURL(/\/trabajos/);

    // La vuelta pasa a «Hechas» como «Devolución» y sale de «Mis trabajos»
    await page.goto('/trabajos/hechas');
    const done = jobCard(page);
    await expect(done).toHaveCount(1);
    await expect(done).toContainText('Devolución');
    await expect(done).toContainText('Devuelta');
    expect(await returnJob(request, rider, 'trabajos/hechos')).toBeTruthy();
    expect(await returnJob(request, rider, 'trabajos/mios')).toBeUndefined();

    // propietario y arrendatario: el alquiler está finalizado
    for (const user of [OWNER, RENTER]) {
      const other = await pageAs(browser, user);
      try {
        await openTracking(other);
        await expect(other.getByText('Alquiler finalizado.')).toBeVisible();
        await expect(other.getByRole('button', { name: 'He devuelto el objeto' })).toHaveCount(0);
      } finally {
        await other.context().close();
      }
    }
    expect((await tracking(request, RENTER)).reservationStatus).toBe('finished');
    expect((await tracking(request, OWNER)).returnTrip?.status).toBe('delivered');
  });

  // Errores de «Aceptar» (simulados: el alquiler ya está devuelto y no queda ninguna vuelta real)
  test('[CP-DVR-09] si otro rider se adelanta o el arrendatario cancela, avisa «Ya asignado a otro rider.» y «El arrendatario ya no necesita esta devolución.»', async ({
    page,
  }) => {
    const taken = { id: '11111111-1111-4111-8111-111111111111', title: 'Proyector Epson Full HD' };
    const cancelled = {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Barbacoa de carbón portátil',
    };
    const cors = { 'Access-Control-Allow-Origin': '*' };
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(
      new Date(),
    );
    const fakeJob = ({ id, title }: { id: string; title: string }) => ({
      id,
      leg: 'return',
      item: { id: `item-${id}`, title },
      startDate: today,
      slot: 'asap',
      fee: '3.00',
      pickupNeighborhood: 'Sants',
      deliveryNeighborhood: 'Gràcia',
    });
    await page.route('**/api/trabajos', (route) =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: { jobs: [fakeJob(taken), fakeJob(cancelled)] },
      }),
    );
    await page.route('**/api/trabajos/*/vuelta/aceptar', (route) => {
      const isTaken = route.request().url().includes(taken.id);
      return route.fulfill({
        status: 409,
        headers: cors,
        json: { error: isTaken ? ALREADY_TAKEN : NO_LONGER_NEEDED },
      });
    });

    await login(page, rider);
    await openJobs(page);
    await expect(page.getByRole('listitem').filter({ hasText: 'Devolución' })).toHaveCount(2);

    await page.getByRole('button', { name: `Aceptar ${taken.title}` }).click();
    await expect(page.getByRole('alert').filter({ hasText: ALREADY_TAKEN })).toContainText(
      taken.title,
    );

    await page.getByRole('button', { name: `Aceptar ${cancelled.title}` }).click();
    await expect(page.getByRole('alert').filter({ hasText: NO_LONGER_NEEDED })).toContainText(
      cancelled.title,
    );
    await expect(page.getByRole('alert').filter({ hasText: ALREADY_TAKEN })).toHaveCount(0);
  });
});
