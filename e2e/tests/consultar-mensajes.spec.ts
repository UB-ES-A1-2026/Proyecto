// Cabecera US-06.02 Consultar mensajes (issue #70) · tests e2e de la tarea #521
// Generado con asistencia de IA (Claude) – revisado por Danyal Anwar, 12/12/2026
// CP-CNV-06 (mejora #716): generado con asistencia de IA – revisado por Max, 13/12/2026
//
// Datos: la conversación de demo es «Taladro percutor Bosch» de ana, por la que pregunta bruno.
// vecino2 no tiene conversaciones. La comparación con la API se hace justo antes de leer la pantalla.
// CP-CNV-05 escribe en la BD con textos únicos (Date.now() y un número aleatorio) y va aparte,
// dentro de su propio describe con retries: 0, así se puede repetir sin volver a ejecutar el seed.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const VECINO2 = { email: 'vecino2@rentit.test', password: PASSWORD };
const VECINO3 = { email: 'vecino3@rentit.test', password: PASSWORD };
const ITEM = 'Taladro percutor Bosch';
const DEMO_TEXTS = [
  '¡Hola! ¿A qué hora te iría bien que lo recogiera?',
  'Sobre las cinco de la tarde, si te va bien.',
  'Perfecto. ¿Incluye las brocas?',
];

type Credentials = { email: string; password: string };
type Auth = { token: string; user: { id: string; username: string } };
type ConversationSummary = {
  id: string;
  item: { id: string; title: string };
  otherUser: { id: string; username: string };
  lastMessage: {
    text: string;
    sentAt: string;
    author: { id: string; username: string };
  };
};
type ConversationDetail = {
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

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function getConversations(
  request: APIRequestContext,
  token: string,
): Promise<ConversationSummary[]> {
  const response = await request.get(`${API_URL}/conversaciones`, {
    headers: authHeaders(token),
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as ConversationSummary[];
}

async function formattedConversationTime(page: Page, sentAt: string): Promise<string> {
  return page.evaluate((value) => {
    const date = new Date(value);
    const now = new Date();
    const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    let day: string;
    if (dayKeyFormatter.format(date) === dayKeyFormatter.format(now)) {
      day = 'Hoy';
    } else {
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (dayKeyFormatter.format(date) === dayKeyFormatter.format(yesterday)) {
        day = 'Ayer';
      } else {
        const formatter =
          date.getFullYear() === now.getFullYear()
            ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' })
            : new Intl.DateTimeFormat('es-ES', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });
        day = formatter.format(date);
      }
    }
    const time = new Intl.DateTimeFormat('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
    return `${day}, ${time}`;
  }, sentAt);
}

async function compareConversationRows(
  page: Page,
  request: APIRequestContext,
  token: string,
  myId: string,
) {
  const conversations = await getConversations(request, token);
  await page.goto('/mensajes');
  await expect(page.getByRole('heading', { level: 1, name: 'Mensajes' })).toBeVisible();
  const rows = page.locator('ul.conversation-list a.conversation-row');
  await expect(rows).toHaveCount(conversations.length);

  for (let index = 0; index < conversations.length; index += 1) {
    const conversation = conversations[index];
    const row = rows.nth(index);
    await expect(row).toHaveAttribute('href', `/mensajes/${conversation.id}`);
    await expect(row.locator('.conversation-name')).toHaveText(conversation.otherUser.username);
    await expect(row.locator('.conversation-item')).toHaveText(conversation.item.title);
    const prefix =
      conversation.lastMessage.author.id === myId ? 'Tú: ' : '';
    await expect(row.locator('.conversation-snippet')).toHaveText(
      `${prefix}${conversation.lastMessage.text}`,
    );
    const time = row.locator('time');
    await expect(time).toHaveAttribute('datetime', conversation.lastMessage.sentAt);
    await expect(time).toHaveText(
      await formattedConversationTime(page, conversation.lastMessage.sentAt),
    );
  }
  return conversations;
}

function uniqueText(prefix: string): string {
  return `${prefix} ${Date.now()} ${Math.floor(Math.random() * 1_000_000)}`;
}

test.describe('US-06.02 Consultar mensajes', () => {
  // Criterio 1
  test('bruno abre Mensajes desde la cabecera y el invitado vuelve a la lista tras iniciar sesión', async ({
    page,
    browser,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    await login(page, BRUNO);
    const nav = page.getByRole('navigation', { name: 'Principal' });
    await nav.getByRole('link', { name: 'Mensajes' }).click();
    await expect(page).toHaveURL(/\/mensajes$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mensajes' })).toBeVisible();
    await expect(
      nav.getByRole('link', { name: 'Mensajes' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(
      page.locator('ul.conversation-list a.conversation-row').filter({
        hasText: ITEM,
      }),
    ).toHaveCount(1);

    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    await guest.goto('/mensajes');
    await expect(guest).toHaveURL(/\/login$/);
    await login(guest, BRUNO);
    await expect(guest).toHaveURL(/\/mensajes$/);
    await expect(
      guest.getByRole('heading', { level: 1, name: 'Mensajes' }),
    ).toBeVisible();
    await guestContext.close();

    expect(bruno.user.username).toBe('bruno');
  });

  // Criterio 2
  test('bruno y ana ven la misma conversación con la otra persona y el objeto', async ({
    page,
    browser,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const brunoList = await getConversations(request, bruno.token);
    const demo = brunoList.find(
      (conversation) =>
        conversation.otherUser.username === 'ana' &&
        conversation.item.title === ITEM,
    );
    expect(demo).toBeDefined();

    const ana = await apiLogin(request, ANA);
    const anaList = await getConversations(request, ana.token);
    const anaDemo = anaList.find((conversation) => conversation.id === demo!.id);
    expect(anaDemo).toBeDefined();
    expect(anaDemo!.otherUser.username).toBe('bruno');
    expect(anaDemo!.item.title).toBe(ITEM);

    await login(page, BRUNO);
    await compareConversationRows(page, request, bruno.token, bruno.user.id);
    const brunoRow = page.locator(`a.conversation-row[href="/mensajes/${demo!.id}"]`);
    await expect(brunoRow.locator('.conversation-name')).toHaveText('ana');
    await expect(brunoRow.locator('.conversation-item')).toHaveText(ITEM);

    const anaContext = await browser.newContext();
    const anaPage = await anaContext.newPage();
    await login(anaPage, ANA);
    await compareConversationRows(anaPage, request, ana.token, ana.user.id);
    const anaRow = anaPage.locator(`a.conversation-row[href="/mensajes/${demo!.id}"]`);
    await expect(anaRow.locator('.conversation-name')).toHaveText('bruno');
    await expect(anaRow.locator('.conversation-item')).toHaveText(ITEM);
    await anaContext.close();
  });

  // Criterios 3 y 4
  test('los mensajes de demo se muestran del más antiguo al más reciente y se puede volver a la lista', async ({
    page,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const list = await getConversations(request, bruno.token);
    const demo = list.find(
      (conversation) =>
        conversation.otherUser.username === 'ana' &&
        conversation.item.title === ITEM,
    );
    expect(demo).toBeDefined();

    const detailResponse = await request.get(
      `${API_URL}/conversaciones/${demo!.id}`,
      { headers: authHeaders(bruno.token) },
    );
    expect(detailResponse.status()).toBe(200);
    const detail = (await detailResponse.json()) as ConversationDetail;
    expect(detail.messages.slice(0, DEMO_TEXTS.length).map(({ text }) => text)).toEqual(
      DEMO_TEXTS,
    );
    for (let index = 1; index < detail.messages.length; index += 1) {
      expect(new Date(detail.messages[index].sentAt).getTime()).toBeGreaterThanOrEqual(
        new Date(detail.messages[index - 1].sentAt).getTime(),
      );
    }

    await login(page, BRUNO);
    await page.goto('/mensajes');
    await page.locator(`a.conversation-row[href="/mensajes/${demo!.id}"]`).click();
    await expect(page).toHaveURL(`/mensajes/${demo!.id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'ana' })).toBeVisible();
    const texts = page
      .getByRole('log', { name: 'Mensajes con ana' })
      .locator('li.chat-message .chat-text');
    await expect(texts).toHaveText(detail.messages.map(({ text }) => text));
    await page.getByRole('link', { name: 'Volver a Mensajes' }).click();
    await expect(page).toHaveURL(/\/mensajes$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mensajes' })).toBeVisible();
  });

  // Criterio 5
  test('vecino2 no tiene conversaciones ni puede abrir la conversación de demo', async ({
    page,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const brunoList = await getConversations(request, bruno.token);
    const demo = brunoList.find((conversation) => conversation.item.title === ITEM);
    expect(demo).toBeDefined();

    const neighbor = await apiLogin(request, VECINO2);
    const neighborList = await getConversations(request, neighbor.token);
    expect(neighborList).toEqual([]);

    const detailResponse = await request.get(
      `${API_URL}/conversaciones/${demo!.id}`,
      { headers: authHeaders(neighbor.token) },
    );
    expect(detailResponse.status()).toBe(404);
    expect(await detailResponse.json()).toEqual({
      error: 'No hemos encontrado esta conversación.',
    });

    await login(page, VECINO2);
    await page.goto('/mensajes');
    await expect(
      page.getByText('Todavía no tienes conversaciones.', { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('ul.conversation-list a.conversation-row'),
    ).toHaveCount(0);

    await page.goto(`/mensajes/${demo!.id}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'No hemos encontrado esta conversación',
      }),
    ).toBeVisible();
    await expect(
      page.locator('li.chat-message'),
    ).toHaveCount(0);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Volver a Mensajes' }),
    ).toHaveAttribute('href', '/mensajes');
  });

  // CP-CNV-06 · mejora #716: en pantallas anchas, lista y conversación juntas; en el móvil, como
  // antes. El campo crece sin barra de scroll hasta unas 6 líneas. No envía nada: no cambia la BD.
  test('en escritorio ancho la lista y la conversación salen juntas y el campo crece sin barra de scroll', async ({
    page,
    request,
  }) => {
    const bruno = await apiLogin(request, BRUNO);
    const list = await getConversations(request, bruno.token);
    expect(list.length).toBeGreaterThan(0);
    const demo = list.find(
      (conversation) =>
        conversation.otherUser.username === 'ana' && conversation.item.title === ITEM,
    );
    expect(demo).toBeDefined();

    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, BRUNO);
    await page.goto('/mensajes');
    const rows = page.getByRole('list', { name: 'Tus conversaciones' }).locator('a.conversation-row');
    const pane = page.getByRole('region', { name: 'Conversación elegida' });
    // Al entrar se abre la primera, marcada en la lista.
    await expect(rows.first()).toHaveAttribute('aria-current', 'true');
    await expect(
      pane.getByRole('log', { name: `Mensajes con ${list[0].otherUser.username}` }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Volver a Mensajes' })).toHaveCount(0);

    // La lista queda a la izquierda de la conversación, en la misma pantalla.
    const listBox = await page.getByRole('list', { name: 'Tus conversaciones' }).boundingBox();
    const paneBox = await pane.boundingBox();
    expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(paneBox!.x);

    await page.locator(`a.conversation-row[href="/mensajes/${demo!.id}"]`).click();
    await expect(page).toHaveURL(`/mensajes/${demo!.id}`);
    await expect(pane.getByRole('log', { name: 'Mensajes con ana' })).toBeVisible();
    await expect(page.locator(`a.conversation-row[href="/mensajes/${demo!.id}"]`)).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(page.getByRole('heading', { level: 1, name: 'Mensajes' })).toBeVisible();

    // El campo: sin barra con pocas líneas; pasado el tope de unas 6, con ella.
    const input = pane.getByRole('textbox', { name: 'Mensaje' });
    const metrics = () =>
      input.evaluate((element) => ({
        overflowY: getComputedStyle(element).overflowY,
        fits: element.scrollHeight <= element.clientHeight,
        height: element.getBoundingClientRect().height,
      }));
    await input.fill('Una');
    const oneLine = await metrics();
    expect(oneLine).toMatchObject({ overflowY: 'hidden', fits: true });
    await input.fill('Una\nDos\nTres\nCuatro');
    const fourLines = await metrics();
    expect(fourLines).toMatchObject({ overflowY: 'hidden', fits: true });
    expect(fourLines.height).toBeGreaterThan(oneLine.height);
    await input.fill('1\n2\n3\n4\n5\n6\n7\n8\n9\n10');
    const tooLong = await metrics();
    expect(tooLong.overflowY).toBe('auto');
    expect(tooLong.fits).toBe(false);
    await input.fill('');

    // En el móvil (390 px), como antes: solo la lista, sin scroll horizontal.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/mensajes');
    await expect(rows.first()).toBeVisible();
    await expect(pane).toHaveCount(0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test.describe('cambia la BD', () => {
    test.describe.configure({ retries: 0 });

    // Criterios 2, 4 y 5
    test('una conversación nueva cambia el orden y las dos partes ven solo sus conversaciones', async ({
      page,
      browser,
      request,
    }) => {
      const bruno = await apiLogin(request, BRUNO);
      const brunoListBefore = await getConversations(request, bruno.token);
      const demo = brunoListBefore.find(
        (conversation) =>
          conversation.otherUser.username === 'ana' &&
          conversation.item.title === ITEM,
      );
      expect(demo).toBeDefined();

      const neighbor = await apiLogin(request, VECINO3);
      const openResponse = await request.post(`${API_URL}/conversaciones`, {
        headers: authHeaders(neighbor.token),
        data: { itemId: demo!.item.id },
      });
      expect(openResponse.status()).toBe(200);
      const { id: newConversationId } = (await openResponse.json()) as { id: string };
      expect(newConversationId).not.toBe(demo!.id);

      const newText = uniqueText('Vecino3 abre el taladro');
      const sendResponse = await request.post(
        `${API_URL}/conversaciones/${newConversationId}/mensajes`,
        {
          headers: authHeaders(neighbor.token),
          data: { text: newText },
        },
      );
      expect(sendResponse.status()).toBe(201);

      const ana = await apiLogin(request, ANA);
      const anaListAfterNeighbor = await getConversations(request, ana.token);
      expect(anaListAfterNeighbor[0]).toMatchObject({
        id: newConversationId,
        otherUser: { username: 'vecino3' },
        item: { id: demo!.item.id, title: ITEM },
        lastMessage: { text: newText },
      });
      expect(anaListAfterNeighbor.map(({ id }) => id)).toContain(demo!.id);

      const neighborList = await getConversations(request, neighbor.token);
      expect(neighborList.map(({ id }) => id)).toEqual([newConversationId]);
      const brunoListWithoutNew = await getConversations(request, bruno.token);
      expect(brunoListWithoutNew.map(({ id }) => id)).not.toContain(newConversationId);

      await login(page, ANA);
      const anaScreenList = await compareConversationRows(
        page,
        request,
        ana.token,
        ana.user.id,
      );
      expect(anaScreenList[0].id).toBe(newConversationId);

      const brunoReply = uniqueText('Bruno responde en el taladro');
      const replyResponse = await request.post(
        `${API_URL}/conversaciones/${demo!.id}/mensajes`,
        {
          headers: authHeaders(bruno.token),
          data: { text: brunoReply },
        },
      );
      expect(replyResponse.status()).toBe(201);

      const anaListAfterReply = await getConversations(request, ana.token);
      expect(anaListAfterReply.map(({ id }) => id)).toEqual([
        demo!.id,
        newConversationId,
      ]);
      expect(anaListAfterReply[0].lastMessage.text).toBe(brunoReply);

      await anaPageReload(page, ana.token, request, ana.user.id, anaListAfterReply);
      await page.locator(`a.conversation-row[href="/mensajes/${demo!.id}"]`).click();
      await expect(page).toHaveURL(`/mensajes/${demo!.id}`);
      await expect(
        page
          .getByRole('log', { name: 'Mensajes con bruno' })
          .locator('li.chat-message .chat-text')
          .last(),
      ).toHaveText(brunoReply);

      const brunoContext = await browser.newContext();
      const brunoPage = await brunoContext.newPage();
      await login(brunoPage, BRUNO);
      await compareConversationRows(
        brunoPage,
        request,
        bruno.token,
        bruno.user.id,
      );
      await expect(
        brunoPage.locator(`a.conversation-row[href="/mensajes/${newConversationId}"]`),
      ).toHaveCount(0);
      const demoRow = brunoPage.locator(
        `a.conversation-row[href="/mensajes/${demo!.id}"]`,
      );
      await expect(demoRow.locator('.conversation-snippet')).toHaveText(
        `Tú: ${brunoReply}`,
      );
      await brunoContext.close();
    });
  });
});

async function anaPageReload(
  page: Page,
  token: string,
  request: APIRequestContext,
  myId: string,
  expected: ConversationSummary[],
) {
  await compareConversationRows(page, request, token, myId);
  expect(expected.map(({ id }) => id)).toEqual(
    (await getConversations(request, token)).map(({ id }) => id),
  );
}
