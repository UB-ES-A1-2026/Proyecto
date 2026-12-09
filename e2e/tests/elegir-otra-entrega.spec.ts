// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * US-05.05 Elegir la otra entrega que ofrece el propietario (issue #446) · tests e2e de la tarea
 * S3-T32 (#519). Un test por criterio de aceptación de la historia (y por error que la historia
 * lista). Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado (solo para el
 * admin, el rider dani y los puntos de recogida).
 *
 * Datos: no se usan las reservas de demo (la «Máquina de coser Singer» y el «Proyector Epson Full
 * HD» siguen siendo de los e2e de los riders y de «Mis solicitudes»). Cada test crea por la API lo
 * que necesita, con cuentas nuevas (POST /auth/register): un propietario que publica un objeto
 * propio con entrega por rider, un arrendatario que lo pide para mañana (Europe/Madrid) con rider
 * y tarjeta simulada, el propietario que lo acepta (queda pagada, sin rider, con la tarifa del
 * rider de 5,00 € cobrada) y el propietario que ofrece otra entrega (US-05.04). Así los tests se
 * pueden repetir sin `db:seed`. Al acabar, el admin retira el objeto y la solicitud se cancela.
 *
 * La cancelación automática si el arrendatario no elige antes del inicio (criterio 6) no está aquí:
 * depende de la hora y la cubren los tests de la API (backend/tests/api/deliveryChoice.test.ts).
 * La campana de notificaciones todavía no está en la web (US-06.03): los avisos se comprueban en
 * la API (GET /notificaciones), que es de donde los leerá la campana.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ADMIN = { email: 'admin@rentit.test', password: PASSWORD };
const DAY_MS = 86_400_000;

const NO_MODE = 'Elige un modo de entrega.';
const NO_POINT = 'Elige un punto de recogida.';
const HOME = 'Recoger en casa del propietario';
const PICKUP = 'Punto de recogida';
const REFUND = /Te hemos devuelto 5,00\s*€ de la entrega por rider\./;

type Mode = 'home' | 'pickup_point';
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
  status: string;
  deliveryOffer: { modes: string[] } | null;
  delivery: { mode: string; pickupPoint: { name: string } | null } | null;
  canChooseDelivery?: boolean;
};
type Notice = { id: string; reservationId: string; message: string };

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
  // Con margen: el primer login puede pillar la web todavía arrancando
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible({ timeout: 15_000 });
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

// El propietario publica un objeto propio con entrega por rider y en su casa; con o sin el modo
// «Punto de recogida» activado en el objeto
async function publishItem(
  request: APIRequestContext,
  ownerToken: string,
  title: string,
  pickupPointDelivery: boolean,
): Promise<string> {
  const categories: { id: string; name: string }[] = await (
    await request.get(`${API_URL}/categorias`)
  ).json();
  const created = await request.post(`${API_URL}/objetos`, {
    headers: auth(ownerToken),
    data: {
      title,
      description: 'Objeto de prueba para el e2e de elegir otra entrega.',
      categoryId: categories.find((category) => category.name === 'Otros')?.id,
      dailyPrice: 95,
      neighborhood: 'Sants',
      address: 'Carrer de Sants, 140, 2º 1ª',
      homeDelivery: true,
      riderDelivery: true,
      pickupPointDelivery,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()).id as string;
}

// Una solicitud pagada, con entrega por rider (5,00 €), para mañana y sin rider, en la que el
// propietario ya ha ofrecido los modos indicados: la que ve el arrendatario con «Elige otra
// entrega»
async function setupOffered(
  request: APIRequestContext,
  modes: Mode[],
  pickupPointDelivery = true,
): Promise<Setup> {
  const owner = await newAccount(request, 'prop');
  const ownerToken = await apiToken(request, owner);
  const renter = await newAccount(request, 'arr');
  const renterToken = await apiToken(request, renter);
  const title = `Proyector e2e ${owner.username}`;
  const itemId = await publishItem(request, ownerToken, title, pickupPointDelivery);
  // Si la preparación falla a medias, el objeto ya publicado se retira igualmente
  try {
    const startDate = addDays(todayInSpain(), 1);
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

    const offered = await request.post(
      `${API_URL}/reservas/${reservationId}/otra-entrega/ofrecer`,
      {
        headers: auth(ownerToken),
        data: { modes },
      },
    );
    expect(offered.status(), await offered.text()).toBe(200);
    return { owner, ownerToken, renter, renterToken, title, itemId, reservationId };
  } catch (error) {
    await cleanUp(request, { itemId }).catch(() => undefined);
    throw error;
  }
}

// Limpieza: el admin retira el objeto y la solicitud se cancela
async function cleanUp(request: APIRequestContext, setup: Pick<Setup, 'itemId'>) {
  const response = await request.post(`${API_URL}/admin/objetos/${setup.itemId}/retirar`, {
    headers: auth(await apiToken(request, ADMIN)),
    data: { reason: 'other', details: 'Limpieza del e2e de elegir otra entrega.' },
  });
  expect(response.status(), await response.text()).toBeLessThan(300);
}

// Cada test crea su solicitud y la limpia al acabar, pase o falle
function withSetup(
  modes: Mode[],
  body: (args: { page: Page; request: APIRequestContext; setup: Setup }) => Promise<void>,
  options: { pickupPointDelivery?: boolean } = {},
) {
  return async ({ page, request }: { page: Page; request: APIRequestContext }) => {
    const setup = await setupOffered(request, modes, options.pickupPointDelivery);
    try {
      await body({ page, request, setup });
    } finally {
      await cleanUp(request, setup);
    }
  };
}

async function noticeMessages(request: APIRequestContext, token: string): Promise<string[]> {
  const response = await request.get(`${API_URL}/notificaciones`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return ((await response.json()).notifications as Notice[]).map((notice) => notice.message);
}

async function myReservation(
  request: APIRequestContext,
  token: string,
  side: 'sent' | 'received',
  reservationId: string,
): Promise<MyReservation> {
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

// «Mis solicitudes» → «Enviadas» o «Recibidas», con la tarjeta del objeto desplegada
async function openCard(
  page: Page,
  section: 'Enviadas' | 'Recibidas',
  title: string,
): Promise<Locator> {
  await page.goto('/mis-solicitudes');
  const card = page
    .getByRole('region', { name: section })
    .locator('.reservation-card')
    .filter({ hasText: title });
  const toggle = card.locator('button.reservation-card-toggle');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  return card;
}

// El formulario de «Elegir otra entrega», abierto
async function openChoiceForm(page: Page, setup: Setup): Promise<Locator> {
  await login(page, setup.renter);
  const card = await openCard(page, 'Enviadas', setup.title);
  await card.getByRole('button', { name: 'Elegir otra entrega' }).click();
  await expect(card.getByRole('group', { name: /^Elige cómo recibir/ })).toBeVisible();
  return card;
}

function modeRadio(card: Locator, name: string): Locator {
  return card.getByRole('radio', { name, exact: true });
}

function confirmButton(card: Locator): Locator {
  return card.getByRole('button', { name: 'Confirmar entrega' });
}

// El resumen verde de «Entrega confirmada»
function summary(card: Locator): Locator {
  return card.getByRole('status').filter({ hasText: 'Entrega confirmada' });
}

test.describe('US-05.05 Elegir la otra entrega que ofrece el propietario', () => {
  // Criterio 1
  test(
    'el arrendatario ve «Elige otra entrega» en su solicitud de «Enviadas»',
    withSetup(['home', 'pickup_point'], async ({ page, setup }) => {
      await login(page, setup.renter);
      const card = await openCard(page, 'Enviadas', setup.title);

      // La tarjeta plegada ya lleva la etiqueta
      await expect(card.locator('.delivery-chip')).toHaveText('Elige otra entrega');
      // Aviso, con su explicación y su botón
      await expect(card.getByText('Elige otra entrega', { exact: true }).last()).toBeVisible();
      await expect(
        card.getByText(
          `Ningún rider ha aceptado tu entrega. ${setup.owner.username} te ofrece otra forma de recibir el objeto.`,
        ),
      ).toBeVisible();
      await expect(card.getByRole('button', { name: 'Elegir otra entrega' })).toBeVisible();
      // La línea de tiempo está en «Otra entrega»
      const timeline = card.getByRole('list', { name: 'Estado de la entrega' });
      await expect(timeline.getByRole('listitem')).toHaveCount(4);
      await expect(timeline.locator('[aria-current="step"]')).toContainText('Otra entrega');
    }),
  );

  // Criterio 1
  test(
    'el arrendatario recibe la notificación «… te ofrece otra entrega para …»',
    withSetup(['home', 'pickup_point'], async ({ request, setup }) => {
      expect(await noticeMessages(request, setup.renterToken)).toContain(
        `${setup.owner.username} te ofrece otra entrega para ${setup.title}`,
      );
      // La API le da la solicitud lista para elegir
      const mine = await myReservation(request, setup.renterToken, 'sent', setup.reservationId);
      expect(mine.canChooseDelivery).toBe(true);
      expect(mine.deliveryOffer?.modes).toEqual(['home', 'pickup_point']);
    }),
  );

  // Criterio 2
  test(
    'si el propietario ofrece los dos modos, el arrendatario solo ve esos dos y ninguno viene marcado',
    withSetup(['home', 'pickup_point'], async ({ page, setup }) => {
      const card = await openChoiceForm(page, setup);

      await expect(card.getByRole('radio', { name: /^(Recoger|Punto)/ })).toHaveCount(2);
      await expect(modeRadio(card, HOME)).not.toBeChecked();
      await expect(modeRadio(card, PICKUP)).not.toBeChecked();
      // El rider no se ofrece de nuevo, y lo que se devuelve se avisa en la pista
      await expect(card.getByRole('radio', { name: /rider/i })).toHaveCount(0);
      await expect(
        card.getByText(`${setup.owner.username} te ofrece estas opciones.`),
      ).toContainText('Te devolvemos los 5,00');
    }),
  );

  // Criterio 2
  test(
    'si el propietario solo ofrece «Punto de recogida», es lo único que se puede elegir',
    withSetup(['pickup_point'], async ({ page, request, setup }) => {
      const card = await openChoiceForm(page, setup);

      await expect(card.getByRole('radio', { name: /^(Recoger|Punto)/ })).toHaveCount(1);
      await expect(modeRadio(card, PICKUP)).toBeChecked();
      await expect(card.getByRole('radio', { name: HOME })).toHaveCount(0);
      // Y la API tampoco deja elegir el que no se ha ofrecido
      const refused = await request.post(
        `${API_URL}/reservas/${setup.reservationId}/otra-entrega/elegir`,
        { headers: auth(setup.renterToken), data: { mode: 'home' } },
      );
      expect(refused.status()).toBe(400);
      expect(
        (await myReservation(request, setup.renterToken, 'sent', setup.reservationId)).delivery
          ?.mode,
      ).toBe('rider');
    }),
  );

  // Criterio 2
  test(
    'si el propietario solo ofrece «Recoger en casa del propietario», es lo único que se puede elegir',
    withSetup(['home'], async ({ page, setup }) => {
      const card = await openChoiceForm(page, setup);

      await expect(card.getByRole('radio', { name: /^(Recoger|Punto)/ })).toHaveCount(1);
      await expect(modeRadio(card, HOME)).toBeChecked();
      await expect(card.getByRole('radio', { name: PICKUP })).toHaveCount(0);
      // Sin punto de recogida que elegir, no hay lista de puntos
      await expect(card.getByText('Puntos cercanos')).toHaveCount(0);
    }),
  );

  // Criterio 3
  test(
    'sin modo elegido se muestra «Elige un modo de entrega.» y no se envía',
    withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
      const card = await openChoiceForm(page, setup);
      let chooseRequests = 0;
      page.on('request', (r) => {
        if (r.url().includes('/otra-entrega/elegir')) chooseRequests += 1;
      });

      await confirmButton(card).click();

      await expect(card.getByText(NO_MODE, { exact: true })).toBeVisible();
      await expect(modeRadio(card, HOME)).toHaveAttribute('aria-invalid', 'true');
      expect(chooseRequests).toBe(0);
      expect(
        (await myReservation(request, setup.renterToken, 'sent', setup.reservationId)).delivery
          ?.mode,
      ).toBe('rider');
      // Al elegir uno, el error desaparece
      await modeRadio(card, HOME).check();
      await expect(card.getByText(NO_MODE, { exact: true })).toHaveCount(0);
    }),
  );

  // Criterio 3
  test(
    'con «Punto de recogida» y sin elegir punto se muestra «Elige un punto de recogida.» y no se envía',
    withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
      const card = await openChoiceForm(page, setup);
      let chooseRequests = 0;
      page.on('request', (r) => {
        if (r.url().includes('/otra-entrega/elegir')) chooseRequests += 1;
      });

      await modeRadio(card, PICKUP).check();
      // Los puntos salen debajo de la fila del modo, en «Puntos cercanos», igual que en US-05.01
      const points = card.getByRole('group', { name: 'Puntos cercanos' });
      await expect(points).toBeVisible();
      await expect(points.getByRole('radio').first()).toBeVisible();
      await confirmButton(card).click();

      await expect(card.getByText(NO_POINT, { exact: true })).toBeVisible();
      await expect(points.getByRole('radio').first()).toHaveAttribute('aria-invalid', 'true');
      expect(chooseRequests).toBe(0);
      expect(
        (await myReservation(request, setup.renterToken, 'sent', setup.reservationId)).delivery
          ?.mode,
      ).toBe('rider');
      // Al elegir un punto, el error desaparece
      await points.getByRole('radio').first().check();
      await expect(card.getByText(NO_POINT, { exact: true })).toHaveCount(0);
    }),
  );

  // Criterio 3 (los puntos de recogida solo salen con ese modo)
  test(
    'los puntos de recogida solo salen al elegir «Punto de recogida»',
    withSetup(['home', 'pickup_point'], async ({ page, setup }) => {
      const card = await openChoiceForm(page, setup);
      await expect(card.getByText('Puntos cercanos')).toHaveCount(0);

      await modeRadio(card, PICKUP).check();
      await expect(card.getByText('Puntos cercanos')).toBeVisible();
      await modeRadio(card, HOME).check();
      await expect(card.getByText('Puntos cercanos')).toHaveCount(0);
    }),
  );

  // Criterio 4
  test(
    'al confirmar un punto de recogida, la solicitud muestra el resumen con el modo nuevo y la tarifa devuelta, y «Ver entrega» lleva al seguimiento',
    withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
      const card = await openChoiceForm(page, setup);
      await modeRadio(card, PICKUP).check();
      const point = card.getByRole('group', { name: 'Puntos cercanos' }).getByRole('radio').first();
      const pointLabel = (await card.locator('label.delivery-point').first().innerText()).split(
        '\n',
      )[0];
      await point.check();
      await confirmButton(card).click();

      // Resumen verde: modo nuevo y reembolso
      const done = summary(card);
      await expect(done).toBeVisible();
      await expect(done).toContainText('Entrega:');
      await expect(done).toContainText(`${PICKUP} · ${pointLabel}`);
      await expect(done).toContainText('Reembolso:');
      await expect(done).toContainText(REFUND);
      await expect(card.getByRole('button', { name: 'Elegir otra entrega' })).toHaveCount(0);
      await expect(card.locator('.delivery-chip')).toHaveCount(0);
      await expect(card.getByText(NO_POINT)).toHaveCount(0);

      // La API lo guarda: modo nuevo, punto elegido y la tarifa del rider devuelta
      const mine = await myReservation(request, setup.renterToken, 'sent', setup.reservationId);
      expect(mine.delivery?.mode).toBe('pickup_point');
      expect(pointLabel).toContain(mine.delivery?.pickupPoint?.name ?? '');
      expect(mine.canChooseDelivery).toBe(false);

      // «Ver entrega» muestra el modo nuevo, no el del rider
      await done.getByRole('link', { name: 'Ver entrega' }).click();
      await expect(page).toHaveURL(new RegExp(`/entregas/${setup.reservationId}$`));
      await expect(
        page.getByRole('heading', { level: 1, name: `Entrega de ${setup.title}` }),
      ).toBeVisible();
      await expect(page.locator('.page-subtitle')).toContainText(PICKUP);
      await expect(page.locator('.page-subtitle')).not.toContainText('Entrega por rider');
    }),
  );

  // Criterio 4
  test(
    'al confirmar «Recoger en casa del propietario», el resumen y «Ver entrega» muestran ese modo',
    withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
      const card = await openChoiceForm(page, setup);
      await modeRadio(card, HOME).check();
      await confirmButton(card).click();

      const done = summary(card);
      await expect(done).toBeVisible();
      await expect(done).toContainText(new RegExp(`Entrega:\\s*${HOME}`));
      await expect(done).toContainText(REFUND);
      expect(
        (await myReservation(request, setup.renterToken, 'sent', setup.reservationId)).delivery
          ?.mode,
      ).toBe('home');

      // Sigue así al recargar
      const reloaded = await openCard(page, 'Enviadas', setup.title);
      await expect(summary(reloaded)).toContainText(new RegExp(`Entrega:\\s*${HOME}`));

      await reloaded.getByRole('link', { name: 'Ver entrega' }).first().click();
      await expect(page).toHaveURL(new RegExp(`/entregas/${setup.reservationId}$`));
      await expect(page.locator('.page-subtitle')).toContainText(HOME);
      await expect(page.locator('.page-subtitle')).not.toContainText('Entrega por rider');
    }),
  );

  // Criterio 4 (objeto sin el modo «Punto de recogida» activado, como el «Proyector Epson» de la demo)
  test(
    'con un objeto sin «Punto de recogida» activado, si el propietario lo ofrece, el arrendatario ve puntos y puede confirmar',
    withSetup(
      ['pickup_point'],
      async ({ page, request, setup }) => {
        const card = await openChoiceForm(page, setup);
        const points = card.getByRole('group', { name: 'Puntos cercanos' });
        await expect(points).toBeVisible();
        await expect(points.getByRole('radio').first()).toBeVisible();
        // Los puntos vienen de la oferta (GET /reservas/:id/otra-entrega/puntos), no del objeto
        const list = await request.get(
          `${API_URL}/reservas/${setup.reservationId}/otra-entrega/puntos`,
          { headers: auth(setup.renterToken) },
        );
        expect(list.status(), await list.text()).toBe(200);

        const pointLabel = (await card.locator('label.delivery-point').first().innerText()).split(
          '\n',
        )[0];
        await points.getByRole('radio').first().check();
        await confirmButton(card).click();

        const done = summary(card);
        await expect(done).toContainText(`${PICKUP} · ${pointLabel}`);
        await expect(done).toContainText(REFUND);
        const mine = await myReservation(request, setup.renterToken, 'sent', setup.reservationId);
        expect(mine.delivery?.mode).toBe('pickup_point');
        expect(pointLabel).toContain(mine.delivery?.pickupPoint?.name ?? '');

        // Al recargar, el reembolso exacto sale de la API
        const reloaded = await openCard(page, 'Enviadas', setup.title);
        await expect(summary(reloaded)).toContainText(`${PICKUP} · ${pointLabel}`);
        await expect(summary(reloaded)).toContainText(REFUND);
      },
      { pickupPointDelivery: false },
    ),
  );

  // Criterio 4
  test(
    'al recargar tras confirmar, el resumen sigue diciendo el reembolso exacto',
    withSetup(['home', 'pickup_point'], async ({ page, setup }) => {
      const card = await openChoiceForm(page, setup);
      await modeRadio(card, HOME).check();
      await confirmButton(card).click();
      await expect(summary(card)).toContainText(REFUND);

      const reloaded = await openCard(page, 'Enviadas', setup.title);
      await expect(summary(reloaded)).toContainText(REFUND);
    }),
  );

  // Criterio 5
  test(
    'el propietario ve «… ha elegido …» en «Recibidas» y recibe la notificación con el modo elegido',
    withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
      expect(
        (await noticeMessages(request, setup.ownerToken)).filter((m) => m.includes('ha elegido')),
      ).toEqual([]);

      await login(page, setup.renter);
      const renterCard = await openCard(page, 'Enviadas', setup.title);
      await renterCard.getByRole('button', { name: 'Elegir otra entrega' }).click();
      await modeRadio(renterCard, PICKUP).check();
      const pointName = (await renterCard.locator('label.delivery-point').first().innerText())
        .split('\n')[0]
        .split(' · ')[0];
      await renterCard
        .getByRole('group', { name: 'Puntos cercanos' })
        .getByRole('radio')
        .first()
        .check();
      await confirmButton(renterCard).click();
      await expect(summary(renterCard)).toBeVisible();

      // Notificación al propietario
      expect(await noticeMessages(request, setup.ownerToken)).toContain(
        `${setup.renter.username} ha elegido el punto de recogida ${pointName} para ${setup.title}.`,
      );

      // Y su solicitud en «Recibidas»
      await login(page, setup.owner);
      const ownerCard = await openCard(page, 'Recibidas', setup.title);
      const chosen = ownerCard.getByRole('status').filter({ hasText: 'ha elegido' });
      await expect(chosen).toContainText(`${setup.renter.username} ha elegido ${PICKUP}`);
      await expect(ownerCard.getByRole('button', { name: 'Ofrecer otra entrega' })).toHaveCount(0);
      await expect(ownerCard.getByText(/^Esperando a que/)).toHaveCount(0);
      const timeline = ownerCard.getByRole('list', { name: 'Estado de la entrega' });
      await expect(timeline.getByRole('listitem').last()).toContainText('Elegida');
    }),
  );

  // Criterio 5
  test(
    'si elige recoger en casa, al propietario le llega «… ha elegido recogida en tu domicilio para …»',
    withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
      const card = await openChoiceForm(page, setup);
      await modeRadio(card, HOME).check();
      await confirmButton(card).click();
      await expect(summary(card)).toBeVisible();

      expect(await noticeMessages(request, setup.ownerToken)).toContain(
        `${setup.renter.username} ha elegido recogida en tu domicilio para ${setup.title}.`,
      );
      await login(page, setup.owner);
      const ownerCard = await openCard(page, 'Recibidas', setup.title);
      await expect(ownerCard.getByRole('status').filter({ hasText: 'ha elegido' })).toContainText(
        `${setup.renter.username} ha elegido ${HOME}`,
      );
    }),
  );

  // Criterio 6: si el arrendatario no elige ninguno antes del inicio, la reserva se cancela sola y
  // se le devuelve todo. No se prueba en e2e: depende de la hora y no se puede cambiar desde el
  // navegador; lo cubren los tests de la API (backend/tests/api/deliveryChoice.test.ts).

  // Errores: solo el arrendatario de esa solicitud ve el botón; la API rechaza al resto
  test(
    'solo el arrendatario ve «Elegir otra entrega» y la API rechaza al resto',
    withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
      // El propietario ve que espera, pero no puede elegir
      await login(page, setup.owner);
      const ownerCard = await openCard(page, 'Recibidas', setup.title);
      await expect(ownerCard.getByText(/^Esperando a que/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Elegir otra entrega' })).toHaveCount(0);

      // La API rechaza al propietario (403), a otro usuario (403) y a quien no ha iniciado sesión
      const url = `${API_URL}/reservas/${setup.reservationId}/otra-entrega/elegir`;
      const body = { mode: 'home' };
      const asOwner = await request.post(url, { headers: auth(setup.ownerToken), data: body });
      expect(asOwner.status()).toBe(403);
      const stranger = await newAccount(request, 'otro');
      const asStranger = await request.post(url, {
        headers: auth(await apiToken(request, stranger)),
        data: body,
      });
      expect(asStranger.status()).toBe(403);
      expect((await request.post(url, { data: body })).status()).toBe(401);
      expect(
        (await myReservation(request, setup.renterToken, 'sent', setup.reservationId)).delivery
          ?.mode,
      ).toBe('rider');
    }),
  );

  // Pantalla ancha: «Mis solicitudes» es lista y detalle
  test.describe('en pantalla ancha', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test(
      'el arrendatario elige la entrega desde el detalle de la solicitud',
      withSetup(['home', 'pickup_point'], async ({ page, request, setup }) => {
        await login(page, setup.renter);
        await page.goto('/mis-solicitudes');
        const row = page
          .getByRole('region', { name: 'Enviadas' })
          .locator('.reservation-card')
          .filter({ hasText: setup.title });
        // La etiqueta sale una sola vez, en la fila de la lista
        await expect(page.locator('.delivery-chip')).toHaveCount(1);
        await row.locator('button.reservation-card-toggle').click();

        const detail = page.getByRole('region', { name: 'Solicitud elegida' });
        await detail.getByRole('button', { name: 'Elegir otra entrega' }).click();
        await modeRadio(detail, HOME).check();
        await confirmButton(detail).click();

        await expect(summary(detail)).toContainText(REFUND);
        expect(
          (await myReservation(request, setup.renterToken, 'sent', setup.reservationId)).delivery
            ?.mode,
        ).toBe('home');
      }),
    );
  });
});
