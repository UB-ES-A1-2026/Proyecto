// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/services/apiClient';
import {
  getConversation,
  isConversationMessage,
  openConversation,
  parseNewMessageEvent,
  sendMessage,
} from '../src/services/conversationService';

const MESSAGE = {
  id: 'm1',
  text: 'Hola',
  sentAt: '2026-12-01T18:02:00.000Z',
  author: { id: 'u1', username: 'ana' },
};

afterEach(() => vi.restoreAllMocks());

describe('conversationService (US-06.01, #525)', () => {
  it('openConversation: POST /conversaciones con el objeto o la reserva y el token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ id: 'c1' }));

    await expect(openConversation('tok', { itemId: 'i1' })).resolves.toEqual({ id: 'c1' });
    await openConversation('tok', { reservationId: 'r1' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/conversaciones$/);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ itemId: 'i1' }));
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer tok' });
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify({ reservationId: 'r1' }));
  });

  it('getConversation: GET /conversaciones/:id con el id escapado', async () => {
    const conversation = {
      id: 'c 1',
      item: { id: 'i1', title: 'Taladro' },
      otherUser: { id: 'u1', username: 'ana' },
      messages: [MESSAGE],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(conversation));

    await expect(getConversation('tok', 'c 1')).resolves.toEqual(conversation);

    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/conversaciones\/c%201$/);
  });

  it('sendMessage: POST /conversaciones/:id/mensajes con { text } y devuelve el mensaje', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json(MESSAGE, { status: 201 }));

    await expect(sendMessage('tok', 'c1', 'Hola')).resolves.toEqual(MESSAGE);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/conversaciones\/c1\/mensajes$/);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ text: 'Hola' }));
  });

  it('los errores de la API llegan como ApiError con su estado y su texto', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'No hemos encontrado esta conversación.' }, { status: 404 }),
    );

    await expect(getConversation('tok', 'c1')).rejects.toMatchObject({
      status: 404,
      message: 'No hemos encontrado esta conversación.',
    });
    await expect(getConversation('tok', 'c1')).rejects.toBeInstanceOf(ApiError);
  });

  describe('evento mensaje.nuevo', () => {
    it('lee { conversationId, message }', () => {
      expect(parseNewMessageEvent({ conversationId: 'c1', message: MESSAGE })).toEqual({
        conversationId: 'c1',
        message: MESSAGE,
      });
    });

    it.each([
      ['sin datos', null],
      ['texto', 'hola'],
      ['sin conversación', { message: MESSAGE }],
      ['mensaje incompleto', { conversationId: 'c1', message: { id: 'm1' } }],
      ['autor sin nombre', { conversationId: 'c1', message: { ...MESSAGE, author: { id: 'u1' } } }],
    ])('descarta %s', (_name, data) => {
      expect(parseNewMessageEvent(data)).toBeNull();
    });

    it('isConversationMessage reconoce un mensaje válido', () => {
      expect(isConversationMessage(MESSAGE)).toBe(true);
      expect(isConversationMessage({ ...MESSAGE, text: 3 })).toBe(false);
    });
  });
});
