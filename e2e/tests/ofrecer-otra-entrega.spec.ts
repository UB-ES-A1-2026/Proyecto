// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
// Mejora #754 (arreglo del e2e del criterio 5): generado con asistencia de IA (Claude) – pendiente de revisar por Kai.
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * US-05.04 Ofrecer otra entrega si ningún rider la acepta (issue #306) · tests e2e de la tarea
 * S3-T31 (#518). Un test por criterio de aceptación de la historia (y por error y supuesto que la
 * historia lista). Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado (solo
 * para los riders dani y oscar, el admin y los puntos de recogida).
 *
 * Datos: no se usan las reservas de demo. Cada test crea por la API lo que necesita, con cuentas
 * nuevas (POST /auth/register): un propietario que publica un objeto propio con entrega por rider,
 * un arrendatario que lo pide para mañana (Europe/Madrid) con rider y el propietario que lo acepta
 * (queda pagada, sin rider). Así la solicitud está dentro de las 24 h del aviso sin depender de
 * ninguna fecha del seed, los tests se pueden repetir sin `db:seed` y ninguno toca lo que ven los
 * e2e de los riders. Al acabar, el admin retira el objeto, con lo que la solicitud se cancela y
 * deja de salir en «Trabajos».
 *
 * La campana de notificaciones todavía no está en la web (US-06.03): los avisos se comprueban en
 * la API (GET /notificaciones), que es de donde los leerá la campana.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const DANI = { email: 'dani@rentit.test', password: PASSWORD };
const DAY_MS = 86_400_000;

const NO_RIDER_TITLE = 'Ningún rider ha aceptado la entrega';
const NO_MODES = 'Elige al menos un modo de entrega.';
const RIDER_ACCEPTED = 'Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.';
const NO_ADDRESS = 'Añade tu dirección en "Editar" para ofrecer este modo.';
const HOME = 'Recoger en casa del propietario';
const PICKUP = 'Punto de recogida';

type Credentials = { email: string; password: string };
type Account = Credentials & { username: string };
type Setup = {
  owner: Account;
  ownerToken: string;
  renter: Account;
  renterToken: string;
  title: string;
  itemId: string;
  reservationId: string;
};
type MyReservation = {
  id: string;
  deliveryOffer: { modes: string[] } | null;
  delivery: { mode: string } | null;
};
type Notice = { id: string; reservationId: string; message: string; link: string };

// Las animaciones de la página no deben mover la lista al pulsar. Por debajo de 1360 px, «Mis
// solicitudes» es una lista de tarjetas que se despliegan (por encima, lista y detalle).
test.use({
  reducedMotion: 'reduce',
  viewport: { width: 1280, height: 900 },
  timezoneId: 'Europe/Madrid',
});

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Hoy en España («AAAA-MM-DD»), como la API: nunca la fecha UTC del runner
function todayInSpain(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function uniqueId(): string {
  return `${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

async function login(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.evaluate(() => window.localStorage.clear());
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

async function apiToken(request: APIRequestContext, user: Credentials): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

// Cuenta nueva con datos únicos
async function newAccount(request: APIRequestContext, prefix: string): Promise<Account> {
  const id = uniqueId();
  const user = {
    username: `${prefix}_${id}`,
    email: `${prefix}${id}@rentit.test`,
    password: PASSWORD,
  };
  const response = await request.post(`${API_URL}/auth/register`, { data: user });
  expect(response.status()).toBe(201);
  return user;
}

// El propietario publica un objeto propio con entrega por rider, en su casa y por punto de recogida
async function publishItem(
  request: APIRequestContext,
  ownerToken: string,
  title: string,
): Promise<string> {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(ownerToken),
    data: {
      title,
      description: 'Objeto de prueba para el e2e de ofrecer otra entrega.',
      categoryId: categories.find((category) => category.name === 'Otros')?.id,
      dailyPrice: 95,
      neighborhood: 'Sants',
      address: 'Carrer de Sants, 140, 2º 1ª',
      homeDelivery: true,
      riderDelivery: true,
      pickupPointDelivery: true,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()).id as string;
}

// Una solicitud pagada, con entrega por rider, para mañana y sin rider: la que ve el propietario
// con el aviso «Ningún rider ha aceptado la entrega»
async function setupNoRider(
  request: APIRequestContext,
  options: { removeAddress?: boolean; startInDays?: number } = {},
): Promise<Setup> {
  const { removeAddress = false, startInDays = 1 } = options;
  const owner = await newAccount(request, 'prop');
  const ownerToken = await apiToken(request, owner);
  const renter = await newAccount(request, 'arr');
  const renterToken = await apiToken(request, renter);
  const title = `Taladro e2e ${owner.username}`;
  const itemId = await publishItem(request, ownerToken, title);

  const startDate = addDays(todayInSpain(), startInDays);
  const created = await request.post(`${API_URL}/reservas`, {
    headers: auth(renterToken),
    data: {
      itemId,
      startDate,
      endDate: startDate,
      deliveryMode: 'rider',
      slot: '17:00-19:00',
      deliveryAddress: `Carrer de la Prova e2e, ${uniqueId()}`,
      deliveryNeighborhood: 'Gràcia',
      confirmationTokenId: 'ctoken_simulado',
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const reservationId: string = (await created.json()).id;
  const accepted = await request.post(`${API_URL}/reservas/${reservationId}/aceptar`, {
    headers: auth(ownerToken),
  });
  expect(accepted.status(), await accepted.text()).toBe(200);
  expect((await accepted.json()).status).toBe('paid');

  if (removeAddress) {
    // Un objeto con rider no se puede publicar sin dirección, pero el propietario puede quitarla
    // después de aceptar la solicitud (dejando solo el punto de recogida): la solicitud no cambia
    const edited = await request.patch(`${API_URL}/objetos/${itemId}`, {
      headers: auth(ownerToken),
      data: {
        title,
        description: 'Objeto de prueba para el e2e de ofrecer otra entrega.',
        dailyPrice: 95,
        deposit: 0,
        neighborhood: 'Sants',
        address: null,
        homeDelivery: false,
        riderDelivery: false,
        pickupPointDelivery: true,
      },
    });
    expect(edited.status(), await edited.text()).toBe(200);
  }
  return { owner, ownerToken, renter, renterToken, title, itemId, reservationId };
}

// Limpieza: el admin retira el objeto y la solicitud se cancela (deja de salir en «Trabajos»)
async function cleanUp(request: APIRequestContext, setup: Setup) {
  const response = await request.post(`${API_URL}/admin/objetos/${setup.itemId}/retirar`, {
    headers: auth(await apiToken(request, ADMIN)),
    data: { reason: 'other', details: 'Limpieza del e2e de ofrecer otra entrega.' },
  });
  expect(response.status(), await response.text()).toBeLessThan(300);
}

// Cada test crea su solicitud y la limpia al acabar, pase o falle
function withSetup(
  options: Parameters<typeof setupNoRider>[1],
  body: (args: { page: Page; request: APIRequestContext; setup: Setup }) => Promise<void>,
) {
  return async ({ page, request }: { page: Page; request: APIRequestContext }) => {
    const setup = await setupNoRider(request, options);
    try {
      await body({ page, request, setup });
    } finally {
      await cleanUp(request, setup);
    }
  };
}

async function notices(request: APIRequestContext, token: string): Promise<Notice[]> {
  const response = await request.get(`${API_URL}/notificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return (await response.json()).notifications;
}

async function noticeMessages(request: APIRequestContext, token: string): Promise<string[]> {
  return (await notices(request, token)).map((notice) => notice.message);
}

async function myReservation(
  request: APIRequestContext,
  token: string,
  side: 'sent' | 'received',
  reservationId: string,
) {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  const reservation = ((await response.json())[side] as MyReservation[]).find(
    (candidate) => candidate.id === reservationId,
  );
  expect(reservation).toBeTruthy();
  return reservation as MyReservation;
}

async function availableJobIds(request: APIRequestContext): Promise<string[]> {
  const response = await request.get(`${API_URL}/trabajos`, {
    headers: auth(await apiToken(request, DANI)),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()).jobs as { id: string }[]).map((job) => job.id);
}

// «Mis solicitudes» → «Recibidas», con la tarjeta del objeto desplegada
async function openReceivedCard(page: Page, title: string): Promise<Locator> {
  await page.goto('/mis-solicitudes');
  const card = page
    .getByRole('region', { name: 'Recibidas' })
    .locator('.reservation-card')
    .filter({ hasText: title });
  const toggle = card.locator('button.reservation-card-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  return card;
}

function timeline(card: Locator): Locator {
  return card.getByRole('list', { name: 'Estado de la entrega' });
}

function modeCheckbox(card: Locator, name: string): Locator {
  return card.getByRole('checkbox', { name });
}

function sendButton(card: Locator): Locator {
  return card.getByRole('button', { name: /^Enviar a / });
}

test.describe('US-05.04 Ofrecer otra entrega si ningún rider la acepta', () => {
  // Criterio 1
  test(
    'el propietario ve «Ningún rider ha aceptado la entrega» con la línea de tiempo en «Recibidas»',
    withSetup({}, async ({ page, setup }) => {
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);

      // La tarjeta plegada ya lleva la etiqueta «Sin rider»
      await expect(card.locator('.delivery-chip')).toHaveText('Sin rider');
      // Aviso, con su botón
      await expect(card.getByText(NO_RIDER_TITLE, { exact: true })).toBeVisible();
      await expect(card.getByRole('button', { name: 'Ofrecer otra entrega' })).toBeVisible();
      // Línea de tiempo de la entrega: el paso actual es «Sin rider»
      const steps = timeline(card).getByRole('listitem');
      await expect(steps).toHaveCount(4);
      await expect(steps.nth(0)).toContainText('Buscando rider');
      await expect(steps.nth(1)).toContainText('Sin rider');
      await expect(steps.nth(2)).toContainText('Otra entrega');
      await expect(steps.nth(3)).toContainText('Elegida');
      await expect(timeline(card).locator('[aria-current="step"]')).toContainText('Sin rider');
      await expect(steps.nth(0)).toContainText('completado');
    }),
  );

  // Criterio 1
  test(
    'el propietario recibe la notificación «Ningún rider ha aceptado la entrega de …» una sola vez',
    withSetup({}, async ({ request, setup }) => {
      const message = `${NO_RIDER_TITLE} de ${setup.title}`;
      // El aviso se crea cuando el propietario lee sus notificaciones o «Mis solicitudes»
      const first = await notices(request, setup.ownerToken);
      expect(
        first
          .filter((notice) => notice.reservationId === setup.reservationId)
          .map((n) => n.message),
      ).toContain(message);
      // Y no se repite al volver a leer
      expect(
        (await notices(request, setup.ownerToken)).filter((notice) => notice.message === message),
      ).toHaveLength(1);
      // El arrendatario no recibe ese aviso
      expect(await noticeMessages(request, setup.renterToken)).not.toContain(message);
    }),
  );

  // Criterio 1 (supuesto: el aviso sale a partir de 24 h antes del inicio)
  test(
    'con el inicio a más de 24 h no hay aviso ni notificación',
    withSetup({ startInDays: 5 }, async ({ page, request, setup }) => {
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);

      await expect(card.locator('.badge').first()).toContainText('Pagada');
      await expect(card.getByText(NO_RIDER_TITLE)).toHaveCount(0);
      await expect(card.getByRole('button', { name: 'Ofrecer otra entrega' })).toHaveCount(0);
      await expect(card.locator('.delivery-chip')).toHaveCount(0);
      expect(await noticeMessages(request, setup.ownerToken)).not.toContain(
        `${NO_RIDER_TITLE} de ${setup.title}`,
      );
    }),
  );

  // Criterio 2
  test(
    'al pulsar «Ofrecer otra entrega» puede marcar «Recoger en casa del propietario», «Punto de recogida» o los dos',
    withSetup({}, async ({ page, setup }) => {
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();

      await expect(
        card.getByRole('group', { name: /Ofrece a .* otra forma de entrega/ }),
      ).toBeVisible();
      const home = modeCheckbox(card, HOME);
      const pickup = modeCheckbox(card, PICKUP);
      await expect(home).toBeEnabled();
      await expect(pickup).toBeEnabled();
      // Solo esos dos modos (el rider no se ofrece)
      await expect(card.getByRole('checkbox')).toHaveCount(2);

      // Cada combinación se puede marcar
      await home.uncheck();
      await pickup.uncheck();
      await home.check();
      await expect(home).toBeChecked();
      await expect(pickup).not.toBeChecked();
      await pickup.check();
      await home.uncheck();
      await expect(home).not.toBeChecked();
      await expect(pickup).toBeChecked();
      await home.check();
      await expect(home).toBeChecked();
      await expect(pickup).toBeChecked();
    }),
  );

  // Criterio 3
  test(
    'sin ningún modo marcado se muestra «Elige al menos un modo de entrega.» y no se envía',
    withSetup({}, async ({ page, request, setup }) => {
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();
      await modeCheckbox(card, HOME).uncheck();
      await modeCheckbox(card, PICKUP).uncheck();
      let offerRequests = 0;
      page.on('request', (r) => {
        if (r.url().includes('/otra-entrega/ofrecer')) offerRequests += 1;
      });

      await sendButton(card).click();

      await expect(card.getByText(NO_MODES, { exact: true })).toBeVisible();
      await expect(modeCheckbox(card, PICKUP)).toHaveAttribute('aria-invalid', 'true');
      // El formulario sigue abierto, no pasa a «Esperando…» y no se ha hecho ninguna petición
      await expect(card.getByText(/^Esperando a que/)).toHaveCount(0);
      expect(offerRequests).toBe(0);
      expect(
        (await myReservation(request, setup.ownerToken, 'received', setup.reservationId))
          .deliveryOffer,
      ).toBeNull();
      // Al marcar uno, el error desaparece
      await modeCheckbox(card, PICKUP).check();
      await expect(card.getByText(NO_MODES, { exact: true })).toHaveCount(0);
    }),
  );

  // Criterio 3 (la API rechaza lo mismo)
  test(
    'la API rechaza una oferta sin modos o con un modo que no existe',
    withSetup({}, async ({ request, setup }) => {
      for (const modes of [[], ['rider'], ['home', 'home'], undefined]) {
        const response = await request.post(
          `${API_URL}/reservas/${setup.reservationId}/otra-entrega/ofrecer`,
          { headers: auth(setup.ownerToken), data: { modes } },
        );
        expect(response.status()).toBe(400);
        expect(await response.json()).toMatchObject({ error: NO_MODES });
      }
      expect(
        (await myReservation(request, setup.ownerToken, 'received', setup.reservationId))
          .deliveryOffer,
      ).toBeNull();
    }),
  );

  // Errores: «Recoger en casa del propietario» sale desactivado si el objeto no tiene dirección
  test(
    'sin dirección en el objeto, «Recoger en casa del propietario» sale desactivado con su aviso',
    withSetup({ removeAddress: true }, async ({ page, request, setup }) => {
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();

      const home = modeCheckbox(card, HOME);
      await expect(home).toBeDisabled();
      await expect(home).not.toBeChecked();
      await expect(card.getByText(NO_ADDRESS, { exact: true })).toBeVisible();
      await expect(modeCheckbox(card, PICKUP)).toBeEnabled();

      // Solo se puede ofrecer el punto de recogida
      await sendButton(card).click();
      await expect(card.getByText(/^Esperando a que/)).toBeVisible();
      await expect(card.locator('.delivery-pill')).toHaveText([PICKUP]);
      expect(
        (await myReservation(request, setup.ownerToken, 'received', setup.reservationId))
          .deliveryOffer?.modes,
      ).toEqual(['pickup_point']);

      // Y la API tampoco deja ofrecer «home» sin dirección
      const other = await setupNoRider(request, { removeAddress: true });
      try {
        const refused = await request.post(
          `${API_URL}/reservas/${other.reservationId}/otra-entrega/ofrecer`,
          { headers: auth(other.ownerToken), data: { modes: ['home'] } },
        );
        expect(refused.status()).toBe(400);
        expect(await refused.json()).toMatchObject({ error: NO_ADDRESS });
      } finally {
        await cleanUp(request, other);
      }
    }),
  );

  // Criterio 4
  test(
    'al enviar con los dos modos, la solicitud pasa a «Esperando a que … elija la entrega.» con los modos ofrecidos',
    withSetup({}, async ({ page, request, setup }) => {
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();
      await modeCheckbox(card, HOME).check();
      await modeCheckbox(card, PICKUP).check();
      await card.getByRole('button', { name: `Enviar a ${setup.renter.username}` }).click();

      const waiting = card.getByRole('status').filter({ hasText: 'Esperando a que' });
      await expect(waiting).toContainText(
        `Esperando a que ${setup.renter.username} elija la entrega.`,
      );
      await expect(waiting.locator('.delivery-pill')).toHaveText([HOME, PICKUP]);
      await expect(card.getByRole('button', { name: 'Ofrecer otra entrega' })).toHaveCount(0);
      await expect(card.locator('.delivery-chip')).toHaveText('Esperando elección');
      await expect(timeline(card).locator('[aria-current="step"]')).toContainText('Otra entrega');

      // Sigue así al recargar
      const reloaded = await openReceivedCard(page, setup.title);
      await expect(
        reloaded.getByText(`Esperando a que ${setup.renter.username} elija la entrega.`),
      ).toBeVisible();
      await expect(reloaded.locator('.delivery-pill')).toHaveText([HOME, PICKUP]);
      expect(
        (await myReservation(request, setup.ownerToken, 'received', setup.reservationId))
          .deliveryOffer?.modes,
      ).toEqual(['home', 'pickup_point']);
    }),
  );

  // Criterio 4
  test(
    'al enviar solo «Punto de recogida», solo ese modo sale como ofrecido',
    withSetup({}, async ({ page, setup }) => {
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();
      await modeCheckbox(card, HOME).uncheck();
      await modeCheckbox(card, PICKUP).check();
      await sendButton(card).click();

      await expect(card.getByText(/^Esperando a que/)).toBeVisible();
      await expect(card.locator('.delivery-pill')).toHaveText([PICKUP]);
    }),
  );

  // Criterio 4
  test(
    'al enviar, la entrega deja de salir en «Trabajos» de los riders y ninguno puede aceptarla',
    withSetup({}, async ({ page, request, setup }) => {
      // Antes, el trabajo está disponible para los riders
      expect(await availableJobIds(request)).toContain(setup.reservationId);

      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();
      await sendButton(card).click();
      await expect(card.getByText(/^Esperando a que/)).toBeVisible();

      expect(await availableJobIds(request)).not.toContain(setup.reservationId);
      const accept = await request.post(`${API_URL}/trabajos/${setup.reservationId}/aceptar`, {
        headers: auth(await apiToken(request, DANI)),
      });
      expect(accept.status()).toBe(409);
    }),
  );

  // Criterio 4
  test(
    'al enviar, el arrendatario recibe los modos ofrecidos y el aviso «… te ofrece otra entrega para …»',
    withSetup({}, async ({ page, request, setup }) => {
      expect(await noticeMessages(request, setup.renterToken)).toEqual([
        expect.stringMatching(/^Han aceptado tu solicitud/),
      ]);

      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();
      await sendButton(card).click();
      await expect(card.getByText(/^Esperando a que/)).toBeVisible();

      expect(await noticeMessages(request, setup.renterToken)).toContain(
        `${setup.owner.username} te ofrece otra entrega para ${setup.title}`,
      );
      // Y la solicitud del arrendatario lleva los modos ofrecidos
      const mine = await myReservation(request, setup.renterToken, 'sent', setup.reservationId);
      expect(mine.deliveryOffer?.modes).toEqual(['home', 'pickup_point']);
    }),
  );

  // Criterio 5
  test(
    'si un rider ya la había aceptado, se muestra «Un rider acaba de aceptar la entrega. Ya no hace falta cambiarla.» y no cambia nada',
    withSetup({}, async ({ page, request, setup }) => {
      // Desde la mejora #754, «Mis solicitudes» se actualiza sola con el canal de tiempo real: al
      // aceptar el rider, la tarjeta pasa a «Entrega por rider» y el formulario desaparece antes
      // de pulsar «Enviar». Aquí se prueba el caso de una pantalla que todavía no se ha enterado
      // (canal cortado), así que se bloquea el canal solo en este test. Sin esto, el click espera
      // un botón que ya no existe hasta agotar los 30 s del test y la limpieza falla.
      await page.route('**/api/eventos/stream', (route) => route.abort());
      await login(page, setup.owner);
      const card = await openReceivedCard(page, setup.title);
      await card.getByRole('button', { name: 'Ofrecer otra entrega' }).click();

      // Con el formulario abierto, un rider acepta la entrega
      const accept = await request.post(`${API_URL}/trabajos/${setup.reservationId}/aceptar`, {
        headers: auth(await apiToken(request, DANI)),
      });
      expect(accept.status(), await accept.text()).toBeLessThan(300);

      await sendButton(card).click();

      await expect(page.getByRole('alert').filter({ hasText: RIDER_ACCEPTED })).toBeVisible();
      await expect(page.getByText(/^Esperando a que/)).toHaveCount(0);
      // No cambia nada: sigue con rider, sin oferta, y el arrendatario no recibe ningún aviso
      const reservation = await myReservation(
        request,
        setup.ownerToken,
        'received',
        setup.reservationId,
      );
      expect(reservation.deliveryOffer).toBeNull();
      expect(reservation.delivery?.mode).toBe('rider');
      expect(await noticeMessages(request, setup.renterToken)).not.toContain(
        `${setup.owner.username} te ofrece otra entrega para ${setup.title}`,
      );
      const refused = await request.post(
        `${API_URL}/reservas/${setup.reservationId}/otra-entrega/ofrecer`,
        { headers: auth(setup.ownerToken), data: { modes: ['pickup_point'] } },
      );
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toEqual({ error: RIDER_ACCEPTED });
    }),
  );

  // Errores: solo el propietario de esa solicitud ve el botón; la API rechaza al resto
  test(
    'solo el propietario ve «Ofrecer otra entrega» y la API rechaza al resto',
    withSetup({}, async ({ page, request, setup }) => {
      // El arrendatario no ve el botón en su solicitud
      await login(page, setup.renter);
      await page.goto('/mis-solicitudes');
      const card = page
        .getByRole('region', { name: 'Enviadas' })
        .locator('.reservation-card')
        .filter({ hasText: setup.title });
      await card.locator('button.reservation-card-toggle').click();
      await expect(card.locator('button.reservation-card-toggle')).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      await expect(page.getByRole('button', { name: 'Ofrecer otra entrega' })).toHaveCount(0);
      await expect(page.getByText(NO_RIDER_TITLE)).toHaveCount(0);

      // La API rechaza al arrendatario (403), a otro usuario (403) y a quien no ha iniciado sesión
      const body = { modes: ['pickup_point'] };
      const url = `${API_URL}/reservas/${setup.reservationId}/otra-entrega/ofrecer`;
      const asRenter = await request.post(url, { headers: auth(setup.renterToken), data: body });
      expect(asRenter.status()).toBe(403);
      const stranger = await newAccount(request, 'otro');
      const asStranger = await request.post(url, {
        headers: auth(await apiToken(request, stranger)),
        data: body,
      });
      expect(asStranger.status()).toBe(403);
      expect((await request.post(url, { data: body })).status()).toBe(401);
      expect(
        (await myReservation(request, setup.ownerToken, 'received', setup.reservationId))
          .deliveryOffer,
      ).toBeNull();
    }),
  );
});
