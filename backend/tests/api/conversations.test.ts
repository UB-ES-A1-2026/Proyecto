// Generado con asistencia de IA (Claude) – revisado por Francesc Curto, 04/12/2026
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/app.js';
import { prisma } from '../../src/repositories/prisma.js';
import {
  CONVERSATION_NOT_FOUND_MESSAGE,
  EMPTY_MESSAGE_MESSAGE,
  ITEM_NOT_FOUND_MESSAGE,
  MESSAGE_TOO_LONG_MESSAGE,
  MISSING_TARGET_MESSAGE,
  OWN_ITEM_MESSAGE,
  RESERVATION_NOT_FOUND_MESSAGE,
} from '../../src/services/conversationService.js';
import { publish } from '../../src/services/realtimeService.js';
import { resetDb } from '../helpers/db.js';
import { createTestItem } from '../helpers/items.js';
import { createTestReservation } from '../helpers/reservations.js';
import {
  createTestRider,
  createTestUser,
  TEST_PASSWORD,
} from '../helpers/users.js';

// El canal en tiempo real de verdad, pero espiado: así se comprueba a quién avisa y con qué.
vi.mock('../../src/services/realtimeService.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../src/services/realtimeService.js')
    >();
  return { ...actual, publish: vi.fn(actual.publish) };
});

// El bucket se sustituye por uno que solo firma URLs, para la foto de perfil de la lista (bug #619).
vi.mock('../../src/repositories/photoStorage.js', () => ({
  UPLOAD_URL_SECONDS: 300,
  VIEW_URL_SECONDS: 3600,
  isStorageConfigured: () => true,
  createViewUrl: async (key: string) => `https://s3.test/ver/${key}`,
}));

// Enviar un mensaje (US-06.01, #487): conversación entre un interesado y el propietario.

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

beforeEach(async () => {
  await resetDb();
  vi.mocked(publish).mockClear();
});

async function loginAs(email: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD });
  return response.body.token as string;
}

// ana publica el objeto; bruno se interesa por él; carla no tiene nada que ver.
async function setup() {
  const ana = await createTestUser();
  const bruno = await createTestUser({
    username: 'bruno',
    email: 'bruno@rentit.test',
  });
  const carla = await createTestUser({
    username: 'carla',
    email: 'carla@rentit.test',
  });
  const item = await createTestItem(ana.id);
  return {
    ana,
    bruno,
    carla,
    item,
    anaToken: await loginAs(ana.email),
    brunoToken: await loginAs(bruno.email),
    carlaToken: await loginAs(carla.email),
  };
}

function open(token: string | undefined, body: unknown) {
  const call = request(app).post('/api/conversaciones');
  if (token) call.set('Authorization', `Bearer ${token}`);
  return call.send(body as object);
}

function get(id: string, token?: string) {
  const call = request(app).get(`/api/conversaciones/${id}`);
  if (token) call.set('Authorization', `Bearer ${token}`);
  return call;
}

function send(id: string, token: string | undefined, body: unknown) {
  const call = request(app).post(`/api/conversaciones/${id}/mensajes`);
  if (token) call.set('Authorization', `Bearer ${token}`);
  return call.send(body as object);
}

describe('POST /api/conversaciones', () => {
  it('returns 401 without a session', async () => {
    expect((await open(undefined, { itemId: UNKNOWN_ID })).status).toBe(401);
  });

  it('opens a conversation from the item and returns the same one the next time', async () => {
    const { item, brunoToken } = await setup();

    const first = await open(brunoToken, { itemId: item.id });
    const second = await open(brunoToken, { itemId: item.id });

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ id: expect.any(String) });
    expect(second.body.id).toBe(first.body.id);
    expect(await prisma.conversation.count()).toBe(1);
  });

  it('opens the same conversation from a reservation, for the renter and for the owner', async () => {
    const { bruno, item, anaToken, brunoToken } = await setup();
    const reservation = await createTestReservation(item.id, bruno.id);
    const fromItem = await open(brunoToken, { itemId: item.id });

    const asRenter = await open(brunoToken, { reservationId: reservation.id });
    const asOwner = await open(anaToken, { reservationId: reservation.id });

    expect(asRenter.body.id).toBe(fromItem.body.id);
    expect(asOwner.body.id).toBe(fromItem.body.id);
  });

  it('returns 404 for a reservation the user does not take part in', async () => {
    const { bruno, item, carlaToken } = await setup();
    const reservation = await createTestReservation(item.id, bruno.id);

    for (const reservationId of [reservation.id, UNKNOWN_ID, 'no-es-un-id']) {
      const response = await open(carlaToken, { reservationId });
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: RESERVATION_NOT_FOUND_MESSAGE });
    }
  });

  it('returns 404 for an item that does not exist, is not published or whose owner is blocked', async () => {
    const { ana, bruno, carlaToken } = await setup();
    const paused = await createTestItem(ana.id, { status: 'paused' });
    await prisma.user.update({
      where: { id: bruno.id },
      data: { status: 'blocked' },
    });
    const blockedOwnersItem = await createTestItem(bruno.id);

    for (const itemId of [UNKNOWN_ID, paused.id, blockedOwnersItem.id]) {
      const response = await open(carlaToken, { itemId });
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: ITEM_NOT_FOUND_MESSAGE });
    }
  });

  it('does not let the owner open a conversation with themselves', async () => {
    const { item, anaToken } = await setup();

    const response = await open(anaToken, { itemId: item.id });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: OWN_ITEM_MESSAGE });
  });

  it('returns 400 without an item or a reservation', async () => {
    const { brunoToken } = await setup();

    const response = await open(brunoToken, {});

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: MISSING_TARGET_MESSAGE });
  });

  it('does not let a rider account use the chat', async () => {
    const { item } = await setup();
    const rider = await createTestRider('approved');

    const response = await open(await loginAs(rider.email), {
      itemId: item.id,
    });

    expect(response.status).toBe(403);
    expect(await prisma.conversation.count()).toBe(0);
  });
});

// bruno pregunta por el objeto de ana: devuelve el id de la conversación.
async function openAsBruno(itemId: string, brunoToken: string) {
  return (await open(brunoToken, { itemId })).body.id as string;
}

describe('GET /api/conversaciones/:id', () => {
  it('shows the item, the other person and the messages from oldest to newest', async () => {
    const { ana, bruno, item, anaToken, brunoToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);
    await send(id, brunoToken, { text: '¿Incluye las brocas?' });
    await send(id, anaToken, { text: 'Sí, todas.' });

    const asBruno = await get(id, brunoToken);
    const asAna = await get(id, anaToken);

    expect(asBruno.status).toBe(200);
    expect(asBruno.body).toMatchObject({
      id,
      item: { id: item.id, title: item.title },
      otherUser: { id: ana.id, username: 'ana' },
    });
    expect(
      asBruno.body.messages.map(
        ({ text, author }: { text: string; author: { username: string } }) =>
          `${author.username}: ${text}`,
      ),
    ).toEqual(['bruno: ¿Incluye las brocas?', 'ana: Sí, todas.']);
    expect(asBruno.body.messages[0].sentAt).toEqual(expect.any(String));
    expect(asAna.body.otherUser).toEqual({ id: bruno.id, username: 'bruno' });
  });

  it('starts with no messages', async () => {
    const { item, brunoToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);

    expect((await get(id, brunoToken)).body.messages).toEqual([]);
  });

  it('returns 404 to anyone who does not take part, and for unknown ids', async () => {
    const { item, brunoToken, carlaToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);

    for (const conversationId of [id, UNKNOWN_ID, 'no-es-un-id']) {
      const response = await get(conversationId, carlaToken);
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: CONVERSATION_NOT_FOUND_MESSAGE });
    }
  });

  it('returns 401 without a session', async () => {
    expect((await get(UNKNOWN_ID)).status).toBe(401);
  });
});

describe('POST /api/conversaciones/:id/mensajes', () => {
  it('saves the trimmed message and notifies only the other person in real time', async () => {
    const { ana, bruno, item, brunoToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);

    const response = await send(id, brunoToken, { text: '  ¿Está libre?  ' });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      text: '¿Está libre?',
      author: { id: bruno.id, username: 'bruno' },
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith([ana.id], 'mensaje.nuevo', {
      conversationId: id,
      message: expect.objectContaining({ text: '¿Está libre?' }),
    });
  });

  it('rejects an empty or blank message without saving it', async () => {
    const { item, brunoToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);

    for (const body of [{}, { text: '   ' }, { text: 7 }]) {
      const response = await send(id, brunoToken, body);
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: EMPTY_MESSAGE_MESSAGE,
        field: 'text',
      });
    }
    expect(await prisma.message.count()).toBe(0);
    expect(publish).not.toHaveBeenCalled();
  });

  it('accepts 1000 characters and rejects 1001', async () => {
    const { item, brunoToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);

    const longest = await send(id, brunoToken, { text: 'a'.repeat(1000) });
    const tooLong = await send(id, brunoToken, { text: 'a'.repeat(1001) });

    expect(longest.status).toBe(201);
    expect(tooLong.status).toBe(400);
    expect(tooLong.body).toEqual({
      error: MESSAGE_TOO_LONG_MESSAGE,
      field: 'text',
    });
  });

  it('returns 404 to anyone who does not take part, before validating the text', async () => {
    const { item, brunoToken, carlaToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);

    const response = await send(id, carlaToken, {});

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: CONVERSATION_NOT_FOUND_MESSAGE });
    expect(await prisma.message.count()).toBe(0);
  });
});

function list(token?: string) {
  const call = request(app).get('/api/conversaciones');
  if (token) call.set('Authorization', `Bearer ${token}`);
  return call;
}

// Consultar mensajes (US-06.02, #488): la lista de conversaciones de la pantalla «Mensajes».
describe('GET /api/conversaciones', () => {
  it('returns 401 without a session', async () => {
    expect((await list()).status).toBe(401);
  });

  it('is empty without conversations, and leaves out those without messages', async () => {
    const { item, anaToken, brunoToken } = await setup();
    await openAsBruno(item.id, brunoToken);

    const asBruno = await list(brunoToken);

    expect(asBruno.status).toBe(200);
    expect(asBruno.body).toEqual([]);
    expect((await list(anaToken)).body).toEqual([]);
  });

  it('shows each participant the other person, the item and the last message', async () => {
    const { ana, bruno, item, anaToken, brunoToken, carlaToken } =
      await setup();
    const id = await openAsBruno(item.id, brunoToken);
    await send(id, brunoToken, { text: '¿Incluye las brocas?' });
    await send(id, anaToken, { text: 'Sí, todas.' });

    const asBruno = await list(brunoToken);
    const asAna = await list(anaToken);

    expect(asBruno.body).toEqual([
      {
        id,
        item: { id: item.id, title: item.title },
        otherUser: { id: ana.id, username: 'ana', photo: null },
        lastMessage: {
          text: 'Sí, todas.',
          sentAt: expect.any(String),
          author: { id: ana.id, username: 'ana' },
        },
      },
    ]);
    expect(asAna.body[0].otherUser).toEqual({
      id: bruno.id,
      username: 'bruno',
      photo: null,
    });
    // carla no participa: no ve nada.
    expect((await list(carlaToken)).body).toEqual([]);
  });

  it('orders the conversations from the most recent message to the oldest', async () => {
    const { bruno, carla, item, brunoToken } = await setup();
    const carlaItem = await createTestItem(carla.id, { title: 'Escalera' });
    const withAna = await openAsBruno(item.id, brunoToken);
    const withCarla = await openAsBruno(carlaItem.id, brunoToken);
    // Horas fijas: la conversación abierta primero tiene el mensaje más reciente.
    await prisma.message.createMany({
      data: [
        {
          conversationId: withAna,
          authorId: bruno.id,
          text: 'Hola, ana',
          sentAt: new Date('2026-12-01T10:00:00Z'),
        },
        {
          conversationId: withCarla,
          authorId: bruno.id,
          text: 'Hola, carla',
          sentAt: new Date('2026-12-01T09:00:00Z'),
        },
        {
          conversationId: withAna,
          authorId: bruno.id,
          text: '¿Sigue disponible?',
          sentAt: new Date('2026-12-02T10:00:00Z'),
        },
      ],
    });

    const response = await list(brunoToken);

    expect(
      response.body.map(
        (c: { id: string; lastMessage: { text: string } }) =>
          `${c.id === withAna ? 'ana' : 'carla'}: ${c.lastMessage.text}`,
      ),
    ).toEqual(['ana: ¿Sigue disponible?', 'carla: Hola, carla']);
  });

  it('does not let a rider account use the chat', async () => {
    const rider = await createTestRider('approved');

    expect((await list(await loginAs(rider.email))).status).toBe(403);
  });

  // Bug #619: la lista no devolvía la foto de la otra persona.
  it('includes the profile photo of the other person, or null', async () => {
    const { ana, bruno, item, anaToken, brunoToken } = await setup();
    await prisma.user.update({
      where: { id: ana.id },
      data: { photoUrl: `usuarios/${ana.id}/a.png` },
    });
    const id = await openAsBruno(item.id, brunoToken);
    await send(id, brunoToken, { text: '¿Sigue disponible?' });

    expect((await list(brunoToken)).body[0].otherUser).toEqual({
      id: ana.id,
      username: 'ana',
      photo: `https://s3.test/ver/usuarios/${ana.id}/a.png`,
    });
    expect((await list(anaToken)).body[0].otherUser).toEqual({
      id: bruno.id,
      username: 'bruno',
      photo: null,
    });
  });

  // Bug #619: con dos mensajes a la misma hora, la lista desempataba por id y la conversación no.
  it('gives the same last message as the conversation when two are sent at the same time', async () => {
    const { bruno, item, brunoToken } = await setup();
    const id = await openAsBruno(item.id, brunoToken);
    const sentAt = new Date('2026-12-01T10:00:00Z');
    // Se insertan en el orden contrario al de sus ids.
    await prisma.message.create({
      data: {
        id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
        conversationId: id,
        authorId: bruno.id,
        text: 'Segundo por id',
        sentAt,
      },
    });
    await prisma.message.create({
      data: {
        id: '00000000-0000-4000-8000-000000000001',
        conversationId: id,
        authorId: bruno.id,
        text: 'Primero por id',
        sentAt,
      },
    });

    const [summary] = (await list(brunoToken)).body;
    const { messages } = (await get(id, brunoToken)).body;

    expect(summary.lastMessage.text).toBe('Segundo por id');
    expect(messages.map((m: { text: string }) => m.text)).toEqual([
      'Primero por id',
      'Segundo por id',
    ]);
  });
});
