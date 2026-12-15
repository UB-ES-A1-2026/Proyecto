// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai, 14/12/2026
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * US-05.10 Pedir un rider para devolver el objeto (issue #733) · tests e2e
 * Casos CP-DVR-01..04 de docs/testing.md · tarea #774. Necesita el frontend y el backend en marcha
 * y `npm run db:seed` ejecutado. Del seed se usa la «Máquina de raclette para 6» de ana, en curso
 * con bruno y con entrega por rider (la usa también el e2e de US-10.05, #734: no la usa nadie más;
 * dani, que hizo la ida, no se toca). Los casos van en orden y el spec deja la petición cancelada,
 * así que la raclette queda «En curso» sin vuelta y el spec se puede repetir sin volver a sembrar.
 * El lado del rider (aceptar y avanzar la vuelta) es US-10.05 (#734), con sus propios e2e.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const OSCAR = { email: 'oscar@rentit.test', password: PASSWORD };
type User = typeof ANA;

const ITEM = 'Máquina de raclette para 6';
const PICKUP_ADDRESS = 'Carrer de Pallars, 120, 3º 1ª';
const NOT_RENTER = 'Solo el arrendatario puede marcar este paso.';
const NOT_PARTICIPANT = 'Solo las personas de esta reserva y su rider pueden ver la entrega.';
const ALREADY_REQUESTED = 'Ya has pedido un rider para devolver el objeto.';
const NOTHING_TO_CANCEL = 'No has pedido ningún rider para devolver el objeto.';
const REQUESTED_NOTICE = `bruno ha pedido un rider para devolverte ${ITEM}`;
const CANCELLED_NOTICE = `bruno ya no necesita rider para devolver ${ITEM}`;

async function login(page: Page, user: User) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

async function apiToken(request: APIRequestContext, user: User): Promise<string> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()).token;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

type Tracking = {
  reservationStatus?: string;
  returnRequest: { fee: string; pickupAddress: string } | null;
  returnTrip: { status: string; code: string | null } | null;
};

async function tracking(request: APIRequestContext, user: User): Promise<Tracking> {
  const response = await request.get(`${API_URL}/entregas/${reservationId}`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  return response.json();
}

async function notices(request: APIRequestContext, user: User) {
  const response = await request.get(`${API_URL}/notificaciones`, {
    headers: auth(await apiToken(request, user)),
  });
  expect(response.status()).toBe(200);
  const { notifications } = (await response.json()) as {
    notifications: { reservationId: string; message: string }[];
  };
  return notifications.filter((notice) => notice.reservationId === reservationId);
}

async function openTracking(page: Page) {
  await page.goto(`/entregas/${reservationId}`);
  await expect(page.getByRole('heading', { level: 1, name: `Entrega de ${ITEM}` })).toBeVisible();
}

function requestBlock(page: Page) {
  return page.getByRole('region', { name: 'Devolver con un rider' });
}

function tripBlock(page: Page) {
  return page.getByRole('region', { name: 'Devolución con rider' });
}

let reservationId: string;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(await apiToken(request, BRUNO)),
  });
  expect(response.status()).toBe(200);
  const { sent } = (await response.json()) as {
    sent: { id: string; status: string; item: { title: string } }[];
  };
  const raclette = sent.find((reservation) => reservation.item.title === ITEM);
  expect(
    raclette?.status,
    'La raclette de bruno tiene que estar «En curso»: ejecuta `npm run db:seed` antes de repetir este spec',
  ).toBe('in_progress');
  reservationId = raclette!.id;
  // Sin vuelta pedida: si un intento anterior se quedó a medias, se cancela antes de empezar.
  if ((await tracking(request, BRUNO)).returnTrip) {
    await request.delete(`${API_URL}/entregas/${reservationId}/vuelta`, {
      headers: auth(await apiToken(request, BRUNO)),
    });
  }
});

test.describe('US-05.10 Pedir un rider para devolver el objeto', () => {
  // Criterio: el arrendatario ve el bloque con la dirección y la tarifa
  test('[CP-DVR-01] el arrendatario ve «Devolver con un rider» con su dirección y la tarifa', async ({
    page,
    request,
  }) => {
    await login(page, BRUNO);
    await openTracking(page);

    const block = requestBlock(page);
    await expect(block).toContainText(`Un rider recoge el objeto en ${PICKUP_ADDRESS}`);
    await expect(block).toContainText(/Tarifa: (3|5|7),00\s€/);
    await expect(block.getByRole('button', { name: 'Pedir un rider' })).toBeEnabled();
    // La API da lo mismo: la tarifa es la de la ida (3, 5 o 7 €) y aún no hay vuelta
    const data = await tracking(request, BRUNO);
    expect(data.returnTrip).toBeNull();
    expect(data.returnRequest?.pickupAddress).toBe(PICKUP_ADDRESS);
    expect(['3.00', '5.00', '7.00']).toContain(data.returnRequest?.fee);
  });

  // Error: solo el arrendatario. ana es la propietaria; oscar es un rider ajeno a la reserva
  test('[CP-DVR-02] la propietaria no ve el bloque y la API rechaza a quien no es el arrendatario', async ({
    page,
    request,
  }) => {
    await login(page, ANA);
    await openTracking(page);
    await expect(page.getByRole('heading', { name: 'Devolver con un rider' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pedir un rider' })).toHaveCount(0);

    const owner = await request.post(`${API_URL}/entregas/${reservationId}/vuelta`, {
      headers: auth(await apiToken(request, ANA)),
    });
    expect(owner.status()).toBe(403);
    expect((await owner.json()).error).toBe(NOT_RENTER);

    const stranger = await request.post(`${API_URL}/entregas/${reservationId}/vuelta`, {
      headers: auth(await apiToken(request, OSCAR)),
    });
    expect(stranger.status()).toBe(403);
    expect((await stranger.json()).error).toBe(NOT_PARTICIPANT);

    const cancel = await request.delete(`${API_URL}/entregas/${reservationId}/vuelta`, {
      headers: auth(await apiToken(request, ANA)),
    });
    expect(cancel.status()).toBe(403);

    const anonymous = await request.post(`${API_URL}/entregas/${reservationId}/vuelta`);
    expect(anonymous.status()).toBe(401);
    // Nada de lo anterior ha creado una vuelta
    expect((await tracking(request, BRUNO)).returnTrip).toBeNull();
  });

  // Pedir y «Ya no necesito rider»: el bloque vuelve
  test('[CP-DVR-03] el arrendatario pide un rider, ve «Buscando rider» y al cancelar vuelve el bloque', async ({
    page,
    request,
  }) => {
    await login(page, BRUNO);
    await openTracking(page);

    await requestBlock(page).getByRole('button', { name: 'Pedir un rider' }).click();
    const dialog = page.getByRole('dialog', { name: 'Pedir un rider para devolverlo' });
    await expect(dialog).toContainText('¿Pedimos un rider?');
    await expect(dialog).toContainText(`Un rider recogerá ${ITEM} en ${PICKUP_ADDRESS}`);
    await dialog.getByRole('button', { name: 'Sí, pedir un rider' }).click();

    await expect(tripBlock(page)).toBeVisible();
    await expect(tripBlock(page)).toContainText('Buscando rider');
    await expect(page.getByRole('heading', { name: 'Devolver con un rider' })).toHaveCount(0);
    await expect(
      tripBlock(page).getByRole('button', { name: 'He devuelto el objeto' }),
    ).toBeVisible();
    const pending = await tracking(request, BRUNO);
    expect(pending.returnTrip?.status).toBe('pending');
    expect(pending.returnRequest).toBeNull();
    // El código lo ve solo el propietario (lo usa #734): el arrendatario no
    expect(pending.returnTrip?.code ?? null).toBeNull();

    await tripBlock(page).getByRole('button', { name: 'Ya no necesito rider' }).click();
    const cancel = page.getByRole('dialog', { name: '¿Ya no necesitas rider?' });
    await expect(cancel).toContainText('El trabajo dejará de estar disponible para los riders.');
    await cancel.getByRole('button', { name: 'Sí, cancelar el rider' }).click();

    await expect(requestBlock(page).getByRole('button', { name: 'Pedir un rider' })).toBeVisible();
    await expect(tripBlock(page)).toHaveCount(0);
    const after = await tracking(request, BRUNO);
    expect(after.returnTrip).toBeNull();
    expect(after.returnRequest?.pickupAddress).toBe(PICKUP_ADDRESS);
  });

  // Lo que ve la propietaria, el 409 de la segunda petición y la cancelación final
  test('[CP-DVR-04] la propietaria recibe el aviso y ve la vuelta; una segunda petición da 409 y bruno cancela', async ({
    page,
    browser,
    request,
  }) => {
    await login(page, BRUNO);
    await openTracking(page);
    await requestBlock(page).getByRole('button', { name: 'Pedir un rider' }).click();
    await page
      .getByRole('dialog', { name: 'Pedir un rider para devolverlo' })
      .getByRole('button', { name: 'Sí, pedir un rider' })
      .click();
    await expect(tripBlock(page)).toContainText('Buscando rider');

    // ana: aviso y vuelta pendiente, con el código de la entrega (lo usará el rider, #734)
    expect(await notices(request, ANA)).toContainEqual(
      expect.objectContaining({ message: REQUESTED_NOTICE }),
    );
    const ownerContext = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const ownerPage = await ownerContext.newPage();
    try {
      await login(ownerPage, ANA);
      await openTracking(ownerPage);
      await expect(tripBlock(ownerPage)).toContainText('Buscando rider');
      await expect(ownerPage.getByRole('button', { name: 'Ya no necesito rider' })).toHaveCount(0);
      await expect(ownerPage.getByRole('button', { name: 'Pedir un rider' })).toHaveCount(0);
    } finally {
      await ownerContext.close();
    }
    const ownerView = await tracking(request, ANA);
    expect(ownerView.returnTrip?.status).toBe('pending');
    expect(ownerView.returnTrip?.code).toMatch(/^\d{6}$/);

    // Error: ya hay petición
    const again = await request.post(`${API_URL}/entregas/${reservationId}/vuelta`, {
      headers: auth(await apiToken(request, BRUNO)),
    });
    expect(again.status()).toBe(409);
    expect((await again.json()).error).toBe(ALREADY_REQUESTED);

    // bruno cancela y ana recibe el segundo aviso
    await tripBlock(page).getByRole('button', { name: 'Ya no necesito rider' }).click();
    await page
      .getByRole('dialog', { name: '¿Ya no necesitas rider?' })
      .getByRole('button', { name: 'Sí, cancelar el rider' })
      .click();
    await expect(requestBlock(page).getByRole('button', { name: 'Pedir un rider' })).toBeVisible();
    expect(await notices(request, ANA)).toContainEqual(
      expect.objectContaining({ message: CANCELLED_NOTICE }),
    );

    // Error: sin petición no hay nada que cancelar. La raclette queda «En curso» sin vuelta
    const nothing = await request.delete(`${API_URL}/entregas/${reservationId}/vuelta`, {
      headers: auth(await apiToken(request, BRUNO)),
    });
    expect(nothing.status()).toBe(409);
    expect((await nothing.json()).error).toBe(NOTHING_TO_CANCEL);
    expect((await tracking(request, BRUNO)).returnTrip).toBeNull();
  });
});
