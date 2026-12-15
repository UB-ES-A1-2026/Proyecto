// Generado con asistencia de IA (Claude) – revisado por Marc Sanz, 13/12/2026
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * US-07.02 Ver el historial de mis pagos (issue #73) · tests e2e de la tarea #685
 * Un test por criterio de aceptación y por error (casos CP-PAG-01..06 de docs/testing.md).
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado. Con bruno (que en el
 * seed tiene pagos cobrados y la «Tienda de campaña para 4 personas» cancelada con penalización)
 * solo se lee, y lo esperado se saca de la API en cada ejecución, no de cifras fijas. La lista
 * vacía usa una cuenta recién registrada.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
type User = typeof BRUNO;

const TENT = 'Tienda de campaña para 4 personas';
const EMPTY_MESSAGE = 'Todavía no has hecho ningún pago.';
const LOAD_ERROR = 'No hemos podido cargar tus pagos. Inténtalo de nuevo más tarde.';
const STATUS: Record<string, string> = {
  paid: 'Pagada',
  in_progress: 'En curso',
  finished: 'Finalizada',
  cancelled: 'Cancelada',
};
const DEPOSIT: Record<string, string> = {
  pending: 'Pendiente',
  held: 'Retenida',
  released: 'Liberada',
  charged: 'Ejecutada',
  collected: 'Retenida',
  returned: 'Devuelta',
};

type Payment = {
  kind: 'rental' | 'extension';
  reservationId: string;
  item: { title: string };
  paidAt: string;
  reservationStatus: string;
  rentalAmount: string;
  deliveryAmount: string;
  totalAmount: string;
  deposit: { amount: string; status: string } | null;
  cancellation: { penaltyAmount: string; refundAmount: string } | null;
};

const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const money = (amount: string) => euros.format(Number(amount));

async function login(page: Page, user: User) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil', exact: true })).toBeVisible();
}

async function paymentsFromApi(request: APIRequestContext, user: User): Promise<Payment[]> {
  const session = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(session.status()).toBe(200);
  const response = await request.get(`${API_URL}/usuarios/me/pagos`, {
    headers: { Authorization: `Bearer ${(await session.json()).token}` },
  });
  expect(response.status()).toBe(200);
  return response.json();
}

function cards(page: Page): Locator {
  return page.locator('.payment-card');
}

// La tarjeta de un pago, por la solicitud a la que lleva: dos pagos pueden ser del mismo objeto.
// Tarea #783: el alquiler y su ampliación cobrada (US-04.10) llevan a la misma solicitud; la
// ampliación es la que tiene el chip «Ampliación». Generado con asistencia de IA – revisado por Alex, 14/12/2026
function card(page: Page, payment: Payment): Locator {
  const sameRequest = cards(page).filter({
    has: page.locator(`a[href$="solicitud=${payment.reservationId}"]`),
  });
  return payment.kind === 'extension'
    ? sameRequest.filter({ has: page.locator('.badge', { hasText: 'Ampliación' }) })
    : sameRequest.filter({ hasNot: page.locator('.badge', { hasText: 'Ampliación' }) });
}

async function openPayments(page: Page) {
  await page.getByRole('link', { name: 'Mi perfil', exact: true }).click();
  await page.getByRole('link', { name: 'Mis pagos' }).click();
  await expect(page).toHaveURL(/\/mis-pagos$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Mis pagos' })).toBeVisible();
}

function cancelledTent(payments: Payment[]): Payment {
  const payment = payments.find((p) => p.item.title === TENT && p.cancellation);
  expect(payment, `Falta el pago cancelado de «${TENT}»: ejecuta \`npm run db:seed\``).toBeTruthy();
  return payment!;
}

test.describe('US-07.02 Ver el historial de mis pagos', () => {
  // Criterio 1
  test('[CP-PAG-01] desde «Mi perfil», «Mis pagos» lleva a los pagos, del más reciente al más antiguo', async ({
    page,
    request,
  }) => {
    const payments = await paymentsFromApi(request, BRUNO);
    expect(payments.length).toBeGreaterThan(1);
    const paidAt = payments.map((p) => p.paidAt);
    expect(paidAt).toEqual([...paidAt].sort().reverse());

    await login(page, BRUNO);
    await openPayments(page);

    await expect(cards(page)).toHaveCount(payments.length);
    const links = await cards(page)
      .getByRole('link')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href') ?? ''));
    expect(links.map((href) => href.split('solicitud=')[1])).toEqual(
      payments.map((p) => p.reservationId),
    );
  });

  // Criterio 2
  test('[CP-PAG-02] cada pago muestra el objeto, las fechas, los importes y el estado de la fianza', async ({
    page,
    request,
  }) => {
    const payments = await paymentsFromApi(request, BRUNO);
    await login(page, BRUNO);
    await openPayments(page);
    await expect(cards(page)).toHaveCount(payments.length);

    for (const payment of payments) {
      const item = card(page, payment);
      await expect(item.getByRole('heading', { level: 2 })).toHaveText(payment.item.title);
      await expect(item).toContainText(STATUS[payment.reservationStatus]);
      await expect(item).toContainText(/\d{1,2}.*\d{4}.*Pagado el \d{1,2} \S+ \d{4}/);
      await expect(item.locator('time')).toHaveAttribute('datetime', payment.paidAt);
      if (payment.kind === 'extension') {
        // Una ampliación cobrada: solo «Días de más» y «Total», sin entrega ni fianza
        await expect(item).toContainText(`Días de más${money(payment.rentalAmount)}`);
        await expect(item).not.toContainText('Entrega');
        await expect(item).not.toContainText('Fianza');
        await expect(item).toContainText(`Total${money(payment.totalAmount)}`);
        continue;
      }
      await expect(item).toContainText(`Alquiler${money(payment.rentalAmount)}`);
      await expect(item).toContainText(`Entrega${money(payment.deliveryAmount)}`);
      await expect(item).toContainText(`Total${money(payment.totalAmount)}`);
      await expect(item).toContainText(
        payment.deposit
          ? `Fianza: ${money(payment.deposit.amount)} · ${DEPOSIT[payment.deposit.status]}`
          : 'Sin fianza',
      );
    }
  });

  // Criterio 3
  test('[CP-PAG-03] en la reserva cancelada se ven la penalización y el reembolso', async ({
    page,
    request,
  }) => {
    const payments = await paymentsFromApi(request, BRUNO);
    const cancelled = cancelledTent(payments);
    await login(page, BRUNO);
    await openPayments(page);

    const tent = card(page, cancelled);
    await expect(tent).toContainText(`Penalización${money(cancelled.cancellation!.penaltyAmount)}`);
    await expect(tent).toContainText(`Reembolso${money(cancelled.cancellation!.refundAmount)}`);
    for (const other of payments.filter((p) => !p.cancellation)) {
      await expect(card(page, other)).not.toContainText('Penalización');
    }
  });

  // Flujo, paso 2
  test('[CP-PAG-04] al pulsar un pago se abre su solicitud en «Mis solicitudes» → «Enviadas»', async ({
    page,
    request,
  }) => {
    const cancelled = cancelledTent(await paymentsFromApi(request, BRUNO));
    await login(page, BRUNO);
    await openPayments(page);

    await card(page, cancelled).getByRole('link', { name: TENT }).click();

    await expect(page).toHaveURL(
      new RegExp(`/mis-solicitudes\\?pestana=enviadas&solicitud=${cancelled.reservationId}$`),
    );
    await expect(
      page
        .getByRole('region', { name: 'Enviadas' })
        .getByRole('button', { name: new RegExp(TENT), expanded: true }),
    ).toBeVisible();
  });

  // Criterio 4
  test('[CP-PAG-05] sin pagos sale el aviso y «Buscar objetos»', async ({ page, request }) => {
    const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const newcomer = {
      username: `pagos_${unique}`,
      email: `pagos${unique}@rentit.test`,
      password: PASSWORD,
    };
    const created = await request.post(`${API_URL}/auth/register`, { data: newcomer });
    expect(created.status(), await created.text()).toBe(201);

    await login(page, newcomer);
    await openPayments(page);

    await expect(page.getByText(EMPTY_MESSAGE)).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Buscar objetos' })).toHaveAttribute(
      'href',
      '/buscar',
    );
  });

  // Errores: la carga falla y sin sesión
  test('[CP-PAG-06] si la carga falla se puede reintentar, y sin sesión no se ven pagos', async ({
    page,
    request,
  }) => {
    expect((await request.get(`${API_URL}/usuarios/me/pagos`)).status()).toBe(401);
    await page.goto('/mis-pagos');
    await expect(page).toHaveURL(/\/login/);

    await login(page, BRUNO);
    let fail = true;
    await page.route('**/api/usuarios/me/pagos', (route) =>
      fail ? route.fulfill({ status: 500, json: { error: 'Error interno.' } }) : route.fallback(),
    );
    await page.goto('/mis-pagos');
    await expect(page.getByRole('alert')).toHaveText(LOAD_ERROR);
    await expect(cards(page)).toHaveCount(0);

    fail = false;
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(cards(page).first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
