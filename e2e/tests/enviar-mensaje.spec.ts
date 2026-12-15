// Cabecera US-06.01 Enviar un mensaje (issue #69) · tests e2e de la tarea #520
// Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 10/12/2026
//
// Datos: la conversación de demo es «Taladro percutor Bosch» de ana, por la que pregunta bruno.
// Su id se obtiene con la API como bruno, abriendo POST /api/conversaciones con itemId.
// Los textos que envían los tests son únicos (Date.now() y un número aleatorio) y solo se
// comprueban esos mensajes: el spec se puede repetir sin ejecutar el seed. Repetir el seed vuelve
// a cargar los mensajes de demo y borra los mensajes de prueba.
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const VECINO = { email: 'vecino1@rentit.test', password: PASSWORD };
const ITEM = 'Taladro percutor Bosch';
const DEMO_TEXTS = [
  '¡Hola! ¿A qué hora te iría bien que lo recogiera?',
  'Sobre las cinco de la tarde, si te va bien.',
  'Perfecto. ¿Incluye las brocas?',
];

type Credentials = { email: string; password: string };
type Auth = { token: string; user: { id: string; username: string } };
type Conversation = {
  id: string;
  item: { id: string; title: string };
  otherUser: { id: string; username: string };
  messages: Array<{
    id: string;
    text: string;
    sentAt: string;
    author: { id: string; username: string };
  }>;
};

async function login(page: Page, user: Credentials) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil' })).toBeVisible();
}

async function apiLogin(request: APIRequestContext, user: Credentials): Promise<Auth> {
  const response = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(response.status()).toBe(200);
  return (await response.json()) as Auth;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function findItemId(request: APIRequestContext, token: string): Promise<string> {
  const response = await request.get(`${API_URL}/objetos?q=taladro`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as {
    items: Array<{ id: string; title: string }>;
  };
  const item = body.items.find(({ title }) => title === ITEM);
  expect(item, `objeto «${ITEM}»`).toBeDefined();
  return item!.id;
}

async function openDemoConversation(
  request: APIRequestContext,
  token: string,
  itemId: string,
): Promise<Conversation> {
  const response = await request.post(`${API_URL}/conversaciones`, {
    headers: auth(token),
    data: { itemId },
  });
  expect(response.status()).toBe(200);
  const { id } = (await response.json()) as { id: string };

  const detailResponse = await request.get(`${API_URL}/conversaciones/${id}`, {
    headers: auth(token),
  });
  expect(detailResponse.status()).toBe(200);
  return (await detailResponse.json()) as Conversation;
}

async function sentReservationId(
  request: APIRequestContext,
  token: string,
): Promise<string> {
  const response = await request.get(`${API_URL}/usuarios/me/reservas`, {
    headers: auth(token),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as {
    sent: Array<{ id: string; item: { title: string } }>;
  };
  const reservation = body.sent.find(({ item }) => item.title === ITEM);
  expect(reservation, `reserva enviada de «${ITEM}»`).toBeDefined();
  return reservation!.id;
}

async function formattedTime(page: Page, sentAt: string): Promise<string> {
  return page.evaluate(
    (value) =>
      new Intl.DateTimeFormat('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(value)),
    sentAt,
  );
}

function uniqueText(prefix: string): string {
  return `${prefix} ${Date.now()} ${Math.floor(Math.random() * 1_000_000)}`;
}

async function openConversationPage(page: Page, conversationId: string) {
  await page.goto(`/mensajes/${conversationId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: /ana|bruno/ }),
  ).toBeVisible();
}

test.describe('US-06.01 Enviar un mensaje', () => {
  // Criterio 1
  test('se abre desde la ficha, con sesión devuelve al objeto y el propietario no puede abrirse una conversación consigo', async ({
    page,
    browser,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const itemId = await findItemId(request, bruno.token);
    const conversation = await openDemoConversation(request, bruno.token, itemId);

    await login(page, BRUNO);
    await page.goto(`/objetos/${itemId}`);
    await page.getByRole('button', { name: 'Enviar mensaje a ana' }).click();
    await expect(page).toHaveURL(`/mensajes/${conversation.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'ana' })).toBeVisible();
    await expect(page.getByRole('log', { name: 'Mensajes con ana' }).getByText(DEMO_TEXTS[0])).toBeVisible();

    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    await guest.goto(`/objetos/${itemId}`);
    await guest.getByRole('button', { name: 'Enviar mensaje a ana' }).click();
    await expect(guest).toHaveURL(/\/login$/);
    await login(guest, BRUNO);
    await expect(guest).toHaveURL(`/objetos/${itemId}`);
    await guestContext.close();

    const anaContext = await browser.newContext();
    const anaPage = await anaContext.newPage();
    await login(anaPage, ANA);
    await anaPage.goto(`/objetos/${itemId}`);
    await expect(anaPage.getByRole('button', { name: /^Enviar mensaje/ })).toHaveCount(0);
    await anaContext.close();

    const ana = await apiLogin(request, ANA);
    const ownResponse = await request.post(`${API_URL}/conversaciones`, {
      headers: auth(ana.token),
      data: { itemId },
    });
    expect(ownResponse.status()).toBe(403);
    expect(await ownResponse.json()).toEqual({
      error: 'No puedes enviarte mensajes a ti mismo.',
    });
  });

  // Criterio 1
  test('se abre desde Mis solicitudes y reserva ajena o de vecino no abre otra conversación', async ({
    page,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const itemId = await findItemId(request, bruno.token);
    const conversation = await openDemoConversation(request, bruno.token, itemId);
    const reservationId = await sentReservationId(request, bruno.token);

    await login(page, BRUNO);
    await page
      .getByRole('navigation', { name: 'Principal' })
      .getByRole('link', { name: 'Mis solicitudes' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Mis solicitudes' })).toBeVisible();
    const sent = page.getByRole('region', { name: 'Enviadas' });
    const card = sent.locator('.reservation-card').filter({ hasText: ITEM }).first();
    await card
      .getByRole('button', { name: new RegExp(`^${ITEM}`) })
      .click();
    await card.getByRole('button', { name: 'Enviar mensaje a ana' }).click();
    await expect(page).toHaveURL(`/mensajes/${conversation.id}`);

    const ana = await apiLogin(request, ANA);
    const anaResponse = await request.post(`${API_URL}/conversaciones`, {
      headers: auth(ana.token),
      data: { reservationId },
    });
    expect(anaResponse.status()).toBe(200);
    expect(await anaResponse.json()).toEqual({ id: conversation.id });

    const neighbor = await apiLogin(request, VECINO);
    const neighborResponse = await request.post(`${API_URL}/conversaciones`, {
      headers: auth(neighbor.token),
      data: { reservationId },
    });
    expect(neighborResponse.status()).toBe(404);
    expect(await neighborResponse.json()).toEqual({
      error: 'No hemos encontrado esta reserva.',
    });
  });

  // Criterio 2; Criterio 3; Criterio 5
  test('ana y bruno ven los mensajes, autores, clases, horas y permisos de lectura', async ({
    page,
    browser,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const itemId = await findItemId(request, bruno.token);
    const conversation = await openDemoConversation(request, bruno.token, itemId);

    const ana = await apiLogin(request, ANA);
    const anaDetailResponse = await request.get(`${API_URL}/conversaciones/${conversation.id}`, {
      headers: auth(ana.token),
    });
    expect(anaDetailResponse.status()).toBe(200);
    const anaDetail = (await anaDetailResponse.json()) as Conversation;
    expect(anaDetail.item.title).toBe(ITEM);
    expect(anaDetail.otherUser.username).toBe('bruno');
    expect(anaDetail.messages.slice(0, 3).map(({ text }) => text)).toEqual(DEMO_TEXTS);
    expect(anaDetail.messages.slice(0, 3).map(({ author }) => author.username)).toEqual([
      'bruno',
      'ana',
      'bruno',
    ]);

    await login(page, ANA);
    await openConversationPage(page, conversation.id);
    await expect(page.getByRole('heading', { level: 1, name: 'bruno' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'bruno' }).getByRole('link', {
        name: 'bruno',
      }),
    ).toHaveAttribute('href', `/usuarios/${anaDetail.otherUser.id}`);

    const log = page.getByRole('log', { name: 'Mensajes con bruno' });
    const items = log.locator('li.chat-message');
    const classes = ['is-theirs', 'is-mine', 'is-theirs'];
    const hiddenLabels = ['bruno, a las', 'Tú, a las', 'bruno, a las'];
    for (let index = 0; index < 3; index += 1) {
      const message = anaDetail.messages[index];
      const item = items.nth(index);
      await expect(item).toHaveClass(new RegExp(classes[index]));
      await expect(item.locator('.chat-text')).toHaveText(message.text);
      await expect(item).toContainText(hiddenLabels[index]);
      const time = item.locator('time');
      await expect(time).toHaveAttribute('datetime', message.sentAt);
      await expect(time).toHaveText(await formattedTime(page, message.sentAt));
    }
    await expect(log.locator('li.chat-day').first()).not.toBeEmpty();

    const field = page.getByRole('textbox', { name: 'Mensaje' });
    await expect(field).toHaveAttribute('placeholder', 'Escribe un mensaje…');
    const send = page.getByRole('button', { name: 'Enviar', exact: true });
    await expect(send).toBeDisabled();
    await field.fill('   ');
    await expect(send).toBeDisabled();

    const brunoContext = await browser.newContext();
    const brunoPage = await brunoContext.newPage();
    await login(brunoPage, BRUNO);
    await openConversationPage(brunoPage, conversation.id);
    await expect(brunoPage.getByRole('heading', { level: 1, name: 'ana' })).toBeVisible();
    const first = brunoPage
      .getByRole('log', { name: 'Mensajes con ana' })
      .locator('li.chat-message')
      .first();
    await expect(first).toHaveClass(/is-mine/);
    await expect(first).toContainText('Tú, a las');
    await brunoContext.close();
  });

  // Criterio 4
  test('se envían con el botón y con Enter, se ven por API y reaparecen para ana, y 1001 caracteres están prohibidos', async ({
    page,
    browser,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const itemId = await findItemId(request, bruno.token);
    const conversation = await openDemoConversation(request, bruno.token, itemId);
    const firstText = uniqueText('Mensaje con botón');
    const secondText = uniqueText('Mensaje con Enter');

    await login(page, BRUNO);
    await openConversationPage(page, conversation.id);
    const field = page.getByRole('textbox', { name: 'Mensaje' });
    await field.fill(firstText);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(field).toHaveValue('');
    const log = page.getByRole('log', { name: 'Mensajes con ana' });
    const sentFirst = log.locator('li.chat-message').filter({ hasText: firstText });
    await expect(sentFirst).toHaveClass(/is-mine/);
    const sentFirstTime = sentFirst.locator('time');
    await expect(sentFirstTime).toHaveText(/^\d{2}:\d{2}$/);

    await field.fill(secondText);
    await field.press('Enter');
    await expect(field).toHaveValue('');
    const last = log.locator('li.chat-message').last();
    await expect(last).toHaveClass(/is-mine/);
    await expect(last.locator('.chat-text')).toHaveText(secondText);

    const ana = await apiLogin(request, ANA);
    const detailResponse = await request.get(`${API_URL}/conversaciones/${conversation.id}`, {
      headers: auth(ana.token),
    });
    const detail = (await detailResponse.json()) as Conversation;
    expect(detail.messages.slice(-2).map(({ text, author }) => ({
      text,
      username: author.username,
    }))).toEqual([
      { text: firstText, username: 'bruno' },
      { text: secondText, username: 'bruno' },
    ]);

    const anaContext = await browser.newContext();
    const anaPage = await anaContext.newPage();
    await login(anaPage, ANA);
    await openConversationPage(anaPage, conversation.id);
    const anaFirst = anaPage
      .getByRole('log', { name: 'Mensajes con bruno' })
      .locator('li.chat-message')
      .filter({ hasText: firstText });
    await expect(anaFirst).toHaveClass(/is-theirs/);
    await expect(anaFirst).toContainText('bruno, a las');
    await anaContext.close();

    await field.fill('a'.repeat(1001));
    await expect(
      page.getByText('El mensaje puede tener como máximo 1000 caracteres. Llevas 1001.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enviar', exact: true })).toBeDisabled();

    const emptyApi = await request.post(`${API_URL}/conversaciones/${conversation.id}/mensajes`, {
      headers: auth(bruno.token),
      data: { text: '   ' },
    });
    expect(emptyApi.status()).toBe(400);
    expect(await emptyApi.json()).toEqual({
      error: 'Escribe un mensaje.',
      field: 'text',
    });

    const longApi = await request.post(`${API_URL}/conversaciones/${conversation.id}/mensajes`, {
      headers: auth(bruno.token),
      data: { text: 'a'.repeat(1001) },
    });
    expect(longApi.status()).toBe(400);
    expect(await longApi.json()).toEqual({
      error: 'El mensaje puede tener como máximo 1000 caracteres.',
      field: 'text',
    });
  });

  // Criterio 6
  test('solo los participantes pueden leer o enviar mensajes y sin sesión se vuelve a login', async ({
    page,
    browser,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const itemId = await findItemId(request, bruno.token);
    const conversation = await openDemoConversation(request, bruno.token, itemId);
    const neighbor = await apiLogin(request, VECINO);

    const getResponse = await request.get(`${API_URL}/conversaciones/${conversation.id}`, {
      headers: auth(neighbor.token),
    });
    expect(getResponse.status()).toBe(404);
    expect(await getResponse.json()).toEqual({
      error: 'No hemos encontrado esta conversación.',
    });

    const forbiddenText = uniqueText('Vecino no puede escribir');
    const postResponse = await request.post(
      `${API_URL}/conversaciones/${conversation.id}/mensajes`,
      {
        headers: auth(neighbor.token),
        data: { text: forbiddenText },
      },
    );
    expect(postResponse.status()).toBe(404);
    expect(await postResponse.json()).toEqual({
      error: 'No hemos encontrado esta conversación.',
    });

    const fakeId = '00000000-0000-4000-8000-000000000000';
    const fakeResponse = await request.get(`${API_URL}/conversaciones/${fakeId}`, {
      headers: auth(neighbor.token),
    });
    expect(fakeResponse.status()).toBe(404);
    expect(await fakeResponse.json()).toEqual({
      error: 'No hemos encontrado esta conversación.',
    });

    const ana = await apiLogin(request, ANA);
    const anaDetailResponse = await request.get(`${API_URL}/conversaciones/${conversation.id}`, {
      headers: auth(ana.token),
    });
    expect((await anaDetailResponse.json()).messages.some((message: { text: string }) => message.text === forbiddenText)).toBe(false);

    const neighborContext = await browser.newContext();
    const neighborPage = await neighborContext.newPage();
    await login(neighborPage, VECINO);
    await neighborPage.goto(`/mensajes/${conversation.id}`);
    await expect(
      neighborPage.getByRole('heading', { level: 1, name: 'No hemos encontrado esta conversación' }),
    ).toBeVisible();
    await expect(neighborPage.getByText('No se muestra ningún mensaje.')).toBeVisible();
    await expect(neighborPage.getByRole('log')).toHaveCount(0);
    await expect(neighborPage.getByRole('textbox', { name: 'Mensaje' })).toHaveCount(0);
    await neighborContext.close();

    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    await guest.goto(`/mensajes/${conversation.id}`);
    await expect(guest).toHaveURL(/\/login$/);
    await guestContext.close();
  });

  // Error
  test('si falla el envío se puede reintentar y el mensaje se guarda exactamente una vez', async ({
    page,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const itemId = await findItemId(request, bruno.token);
    const conversation = await openDemoConversation(request, bruno.token, itemId);
    const text = uniqueText('Mensaje que falla');
    let failing = true;

    await login(page, BRUNO);
    await page.route(`**/api/conversaciones/${conversation.id}/mensajes`, async (route) => {
      if (route.request().method() === 'POST' && failing) {
        await route.fulfill({
          status: 500,
          headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: 'Error interno del servidor' }),
        });
      } else {
        await route.continue();
      }
    });

    await openConversationPage(page, conversation.id);
    const field = page.getByRole('textbox', { name: 'Mensaje' });
    await field.fill(text);
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(
      page.getByRole('alert').filter({
        hasText: 'No hemos podido enviar el mensaje. Inténtalo de nuevo.',
      }),
    ).toBeVisible();
    const failed = page.locator('li.chat-message').filter({ hasText: text });
    await expect(failed).toContainText('Sin enviar');
    await expect(field).toHaveValue(text);

    failing = false;
    await failed.getByRole('button', { name: 'Reintentar' }).click();
    await expect(field).toHaveValue('');
    const retried = page.locator('li.chat-message').filter({ hasText: text });
    await expect(retried).not.toContainText('Sin enviar');
    await expect(retried.locator('time')).toHaveText(/^\d{2}:\d{2}$/);

    const ana = await apiLogin(request, ANA);
    const detailResponse = await request.get(`${API_URL}/conversaciones/${conversation.id}`, {
      headers: auth(ana.token),
    });
    const detail = (await detailResponse.json()) as Conversation;
    expect(detail.messages.filter(({ text: savedText }) => savedText === text)).toHaveLength(1);
  });
});
