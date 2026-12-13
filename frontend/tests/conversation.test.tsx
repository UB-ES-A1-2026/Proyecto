// Generado con asistencia de IA (Claude) – pendiente de revisar por Max
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Conversation, ConversationMessage } from '../src/services/conversationService';
import { renderRoute } from './renderRoute';
import { sseResponse } from './trackingFixtures';

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

const ANA = { id: 'u1', username: 'ana' };
const BRUNO = { id: 'u2', username: 'bruno' };

function msg(id: string, author: typeof ANA, text: string, sentAt: string): ConversationMessage {
  return { id, text, sentAt, author };
}

const CONVERSATION: Conversation = {
  id: 'c1',
  item: { id: 'i1', title: 'Taladro percutor Bosch' },
  otherUser: ANA,
  messages: [
    msg('m1', ANA, '¿A qué hora te iría bien recogerlo?', '2026-12-01T18:02:00'),
    msg('m2', BRUNO, 'Sobre las cinco de la tarde.', '2026-12-01T18:10:00'),
    msg('m3', BRUNO, '¿Incluye las brocas?', '2026-12-01T18:12:00'),
  ],
};

const ITEM = {
  id: 'i1',
  title: 'Taladro percutor Bosch',
  status: 'published',
  photos: [{ id: 'f1', url: 'https://ejemplo.test/taladro.jpg' }],
  owner: { id: 'u1', username: 'ana', photo: null },
};

const RESERVATION = {
  id: 'r1',
  item: { id: 'i1', title: 'Taladro percutor Bosch' },
  startDate: '2026-12-08',
  endDate: '2026-12-10',
  totalPrice: '18.00',
  status: 'accepted',
  renter: BRUNO,
  owner: ANA,
  createdAt: '2026-12-01T10:00:00.000Z',
  myRating: null,
  receivedRating: null,
};

type Handlers = {
  conversation?: () => Response;
  send?: (body: { text: string }) => Response | Promise<Response>;
  reservations?: { sent: unknown[]; received: unknown[] };
  item?: () => Response;
  stream?: () => Response;
};

// Simula la API: la conversación, el envío, el objeto, «Mis solicitudes» y el canal.
function mockApi(handlers: Handlers = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/eventos/stream')) return handlers.stream?.() ?? sseResponse().response;
    if (url.endsWith('/conversaciones/c1/mensajes')) {
      const body = JSON.parse(String(init?.body)) as { text: string };
      return handlers.send
        ? handlers.send(body)
        : Response.json(msg('m-new', BRUNO, body.text, '2026-12-01T18:20:00'), { status: 201 });
    }
    if (url.endsWith('/conversaciones/c1')) {
      return handlers.conversation?.() ?? Response.json(CONVERSATION);
    }
    if (url.endsWith('/objetos/i1')) {
      return handlers.item?.() ?? Response.json(ITEM);
    }
    if (url.endsWith('/usuarios/me/reservas')) {
      return Response.json(handlers.reservations ?? { sent: [RESERVATION], received: [] });
    }
    return Response.json({ error: 'No encontrado.' }, { status: 404 });
  });
}

function posts(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(
    ([url, init]) => init?.method === 'POST' && String(url).endsWith('/mensajes'),
  );
}

function gets(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([url, init]) => {
    const path = String(url);
    return (init?.method ?? 'GET') === 'GET' && path.endsWith('/conversaciones/c1');
  });
}

function event(id: string, conversationId: string, message: ConversationMessage) {
  return `id: ${id}\nevent: mensaje.nuevo\ndata: ${JSON.stringify({ conversationId, message })}\n\n`;
}

async function openConversation() {
  const view = renderRoute('/mensajes/c1');
  await screen.findByRole('log');
  return view;
}

beforeEach(() => localStorage.setItem('rentit.session', JSON.stringify(SESSION)));
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Conversación (US-06.01, #525): ver', () => {
  it('sin sesión lleva al login y después vuelve a la conversación', async () => {
    localStorage.clear();
    mockApi();

    const { router } = renderRoute('/mensajes/c1');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ from: '/mensajes/c1' });
  });

  it('enseña la otra persona, el objeto y los mensajes del más antiguo al más reciente', async () => {
    mockApi();

    await openConversation();

    expect(screen.getByRole('heading', { level: 1, name: 'ana' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ana' })).toHaveAttribute('href', '/usuarios/u1');
    const log = screen.getByRole('log', { name: 'Mensajes con ana' });
    const texts = within(log)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(texts[1]).toContain('¿A qué hora te iría bien recogerlo?');
    expect(texts[2]).toContain('Sobre las cinco de la tarde.');
    expect(texts[3]).toContain('¿Incluye las brocas?');
  });

  it('cada mensaje dice su autor y su hora (también para el lector de pantalla)', async () => {
    mockApi();

    await openConversation();

    const log = screen.getByRole('log');
    expect(within(log).getByText(/^ana, a las 18:02:/)).toBeInTheDocument();
    expect(within(log).getByText(/^Tú, a las 18:10:/)).toBeInTheDocument();
    expect(log.querySelector('time[datetime="2026-12-01T18:02:00"]')).toHaveTextContent('18:02');
  });

  it('los míos van a la derecha y los de la otra persona a la izquierda, agrupados por día', async () => {
    mockApi();

    const { container } = await openConversation();

    const bubbles = container.querySelectorAll('.chat-message');
    expect(bubbles[0]).toHaveClass('is-theirs');
    expect(bubbles[1]).toHaveClass('is-mine', 'is-first');
    expect(bubbles[2]).toHaveClass('is-mine', 'is-last');
    // Un solo separador de día, con la fecha completa para el lector de pantalla.
    expect(container.querySelectorAll('.chat-day')).toHaveLength(1);
    expect(screen.getByText('1 de diciembre de 2026')).toBeInTheDocument();
  });

  it('separa por días cuando los mensajes son de días distintos', async () => {
    mockApi({
      conversation: () =>
        Response.json({
          ...CONVERSATION,
          messages: [
            msg('m1', ANA, 'Hola', '2026-11-30T10:00:00'),
            msg('m2', BRUNO, 'Buenas', '2026-12-01T10:00:00'),
          ],
        }),
    });

    const { container } = await openConversation();

    expect(container.querySelectorAll('.chat-day')).toHaveLength(2);
  });

  it('el texto se enseña tal cual, sin interpretar HTML', async () => {
    mockApi({
      conversation: () =>
        Response.json({
          ...CONVERSATION,
          messages: [
            msg('m1', ANA, '<b>negrita</b> <img src=x onerror=alert(1)>', '2026-12-01T10:00:00'),
          ],
        }),
    });

    const { container } = await openConversation();

    expect(screen.getByText('<b>negrita</b> <img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(container.querySelector('.chat-log b, .chat-log img')).toBeNull();
  });

  it('con una reserva entre las dos personas, la tarjeta enseña fechas, importe y estado, y enlaza a «Mis solicitudes»', async () => {
    mockApi();

    await openConversation();

    const card = await screen.findByRole('region', { name: 'Objeto de la conversación' });
    await within(card).findByText('Aceptada');
    expect(card).toHaveTextContent('8–10 dic. 2026');
    expect(card).toHaveTextContent(/18,00\s*€/);
    expect(within(card).getByRole('link', { name: 'Taladro percutor Bosch' })).toHaveAttribute(
      'href',
      '/objetos/i1',
    );
    expect(within(card).getByRole('link', { name: 'Ver solicitud' })).toHaveAttribute(
      'href',
      '/mis-solicitudes',
    );
    expect(card.querySelector('img')).toHaveAttribute('src', 'https://ejemplo.test/taladro.jpg');
  });

  it('sin reserva, la tarjeta solo lleva al objeto', async () => {
    mockApi({ reservations: { sent: [], received: [] } });

    await openConversation();

    const card = screen.getByRole('region', { name: 'Objeto de la conversación' });
    await waitFor(() => expect(card.querySelector('img')).not.toBeNull());
    expect(within(card).getByRole('link', { name: 'Ver objeto' })).toHaveAttribute(
      'href',
      '/objetos/i1',
    );
    expect(within(card).queryByText('Aceptada')).not.toBeInTheDocument();
  });

  it('dice «Propietaria» si la otra persona tiene el objeto y «Interesado» si no', async () => {
    mockApi();
    const { unmount } = await openConversation();
    expect(await screen.findByText('Propietaria')).toBeInTheDocument();
    unmount();

    // Ahora quien mira es ana, la propietaria: la otra persona es bruno, el interesado.
    localStorage.setItem(
      'rentit.session',
      JSON.stringify({ ...SESSION, user: { ...SESSION.user, id: 'u1', username: 'ana' } }),
    );
    mockApi({ conversation: () => Response.json({ ...CONVERSATION, otherUser: BRUNO }) });
    renderRoute('/mensajes/c1');
    expect(await screen.findByText('Interesado')).toBeInTheDocument();
  });

  it('si no se puede cargar el objeto ni las solicitudes, la conversación funciona igual', async () => {
    mockApi({
      item: () => Response.json({ error: 'No encontrado.' }, { status: 404 }),
      reservations: undefined,
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await openConversation();

    expect(screen.getByText('¿Incluye las brocas?')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Ver solicitud' })).toBeInTheDocument();
  });

  it('conversación sin mensajes: invita a escribir el primero y enseña el campo', async () => {
    mockApi({ conversation: () => Response.json({ ...CONVERSATION, messages: [] }) });

    await openConversation();

    expect(screen.getByText('Aún no hay mensajes.')).toBeInTheDocument();
    expect(screen.getByText('Escribe el primero para saludar a ana.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toBeInTheDocument();
  });

  it.each([404, 403])(
    'una conversación ajena (%i) dice «No hemos encontrado esta conversación»',
    async (status) => {
      mockApi({
        conversation: () =>
          Response.json({ error: 'No hemos encontrado esta conversación.' }, { status }),
      });

      renderRoute('/mensajes/c1');

      const heading = await screen.findByRole('heading', {
        name: 'No hemos encontrado esta conversación',
      });
      // El foco llega al título justo después de pintarlo: se espera para no depender del tiempo.
      await waitFor(() => expect(heading).toHaveFocus());
      expect(screen.getByText('No se muestra ningún mensaje.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Volver a Mensajes' })).toHaveAttribute(
        'href',
        '/mensajes',
      );
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    },
  );

  it('si falla la carga, lo dice y deja reintentar', async () => {
    let fail = true;
    mockApi({
      conversation: () =>
        fail ? Response.json({ error: 'Error.' }, { status: 500 }) : Response.json(CONVERSATION),
    });

    renderRoute('/mensajes/c1');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar la conversación. Inténtalo de nuevo más tarde.',
    );
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('log')).toBeInTheDocument();
  });

  it('un 401 cierra la sesión y lleva al login', async () => {
    mockApi({
      conversation: () => Response.json({ error: 'Sesión no válida.' }, { status: 401 }),
    });

    const { router } = renderRoute('/mensajes/c1');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('accesibilidad: el listado es un «log» educado, con nombre, y el campo tiene etiqueta', async () => {
    mockApi();

    await openConversation();

    const log = screen.getByRole('log', { name: 'Mensajes con ana' });
    expect(log).toHaveAttribute('aria-live', 'polite');
    // Se puede desplazar con el teclado.
    expect(log).toHaveAttribute('tabindex', '0');
    expect(screen.getByLabelText('Mensaje')).toBe(
      screen.getByPlaceholderText('Escribe un mensaje…'),
    );
  });
});

describe('Conversación (US-06.01, #525): enviar', () => {
  it('«Enviar» añade el mensaje al final, vacía el campo y lo manda recortado', async () => {
    const fetchMock = mockApi();
    await openConversation();
    const input = screen.getByRole('textbox', { name: 'Mensaje' });

    await userEvent.type(input, '  ¿Mañana a las 5?  ');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByText('¿Mañana a las 5?')).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(JSON.parse(String(posts(fetchMock)[0][1]?.body))).toEqual({ text: '¿Mañana a las 5?' });
    // Una vez guardado ya no está «Enviando…» y lleva su hora.
    await waitFor(() => expect(screen.queryByText('Enviando…')).not.toBeInTheDocument());
    const items = within(screen.getByRole('log')).getAllByRole('listitem');
    expect(items[items.length - 1]).toHaveTextContent('¿Mañana a las 5?');
    expect(items[items.length - 1]).toHaveTextContent('18:20');
  });

  it('mientras se envía, la burbuja dice «Enviando…» (se añade sin esperar a la API)', async () => {
    let finish: (response: Response) => void = () => undefined;
    mockApi({ send: () => new Promise<Response>((resolve) => (finish = resolve)) });
    await openConversation();

    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');

    expect(screen.getByText('Enviando…')).toBeInTheDocument();
    expect(screen.getByText('Hola')).toBeInTheDocument();
    finish(Response.json(msg('m-new', BRUNO, 'Hola', '2026-12-01T18:20:00'), { status: 201 }));
    await waitFor(() => expect(screen.queryByText('Enviando…')).not.toBeInTheDocument());
  });

  it('«Enter» envía y «Mayús + Enter» salta de línea sin enviar', async () => {
    const fetchMock = mockApi();
    await openConversation();
    const input = screen.getByRole('textbox', { name: 'Mensaje' });

    await userEvent.type(input, 'Primera{Shift>}{Enter}{/Shift}Segunda');
    expect(input).toHaveValue('Primera\nSegunda');
    expect(posts(fetchMock)).toHaveLength(0);

    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(String(posts(fetchMock)[0][1]?.body))).toEqual({
      text: 'Primera\nSegunda',
    });
  });

  it('con el campo vacío o solo con espacios, «Enviar» está desactivado y «Enter» no hace nada', async () => {
    const fetchMock = mockApi();
    await openConversation();
    const input = screen.getByRole('textbox', { name: 'Mensaje' });
    const button = screen.getByRole('button', { name: 'Enviar' });

    expect(button).toBeDisabled();
    await userEvent.type(input, '   ');
    expect(button).toBeDisabled();
    await userEvent.keyboard('{Enter}');

    expect(posts(fetchMock)).toHaveLength(0);
    expect(within(screen.getByRole('log')).getAllByRole('listitem')).toHaveLength(4);
  });

  it('no envía mientras se está componiendo un carácter (IME)', async () => {
    const fetchMock = mockApi();
    await openConversation();
    const input = screen.getByRole('textbox', { name: 'Mensaje' });

    await userEvent.type(input, 'は');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });

    expect(posts(fetchMock)).toHaveLength(0);
  });

  it('el contador sale cerca de las 1000 y, pasado el límite, no deja enviar', async () => {
    const fetchMock = mockApi();
    await openConversation();
    const input = screen.getByRole('textbox', { name: 'Mensaje' });
    const button = screen.getByRole('button', { name: 'Enviar' });

    fireEvent.change(input, { target: { value: 'a'.repeat(899) } });
    expect(screen.queryByText(/\/ 1000/)).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'a'.repeat(950) } });
    expect(screen.getByText('950 / 1000')).toBeInTheDocument();
    expect(button).toBeEnabled();

    fireEvent.change(input, { target: { value: 'a'.repeat(1001) } });
    expect(
      screen.getByText(/El mensaje puede tener como máximo 1000 caracteres/),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(button).toBeDisabled();
    await userEvent.type(input, '{Enter}');
    expect(posts(fetchMock)).toHaveLength(0);

    // Los espacios de los extremos no cuentan.
    fireEvent.change(input, { target: { value: `  ${'a'.repeat(1000)}  ` } });
    expect(button).toBeEnabled();
  });

  it('si falla el envío, lo dice, marca el mensaje y conserva el texto en el campo', async () => {
    mockApi({ send: () => Response.json({ error: 'Error.' }, { status: 500 }) });
    await openConversation();
    const input = screen.getByRole('textbox', { name: 'Mensaje' });

    await userEvent.type(input, '¿Incluye las brocas?{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido enviar el mensaje. Inténtalo de nuevo.',
    );
    expect(input).toHaveValue('¿Incluye las brocas?');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Sin enviar')).toBeInTheDocument();
    expect(screen.getByText(/mensaje sin enviar/)).toBeInTheDocument();
  });

  it('un fallo de red también conserva el texto', async () => {
    const fetchMock = mockApi();
    await openConversation();
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/mensajes')) throw new TypeError('Failed to fetch');
      return Response.json({ error: 'No encontrado.' }, { status: 404 });
    });

    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('No hemos podido enviar el mensaje');
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('Hola');
  });

  it('«Reintentar» vuelve a mandarlo y, si sale bien, desaparece el error', async () => {
    let fail = true;
    const fetchMock = mockApi({
      send: (body) =>
        fail
          ? Response.json({ error: 'Error.' }, { status: 500 })
          : Response.json(msg('m-new', BRUNO, body.text, '2026-12-01T18:20:00'), { status: 201 }),
    });
    await openConversation();
    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');
    await screen.findByText('Sin enviar');

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(screen.queryByText('Sin enviar')).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('');
    expect(screen.getAllByText('Hola')).toHaveLength(1);
    expect(posts(fetchMock)).toHaveLength(2);
  });

  it('al volver a pulsar «Enviar» con el texto conservado, no queda duplicado el intento fallido', async () => {
    let fail = true;
    mockApi({
      send: (body) =>
        fail
          ? Response.json({ error: 'Error.' }, { status: 500 })
          : Response.json(msg('m-new', BRUNO, body.text, '2026-12-01T18:20:00'), { status: 201 }),
    });
    await openConversation();
    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');
    await screen.findByText('Sin enviar');

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(screen.queryByText('Sin enviar')).not.toBeInTheDocument());
    expect(screen.getAllByText('Hola')).toHaveLength(1);
  });

  it('un 401 al enviar cierra la sesión', async () => {
    mockApi({ send: () => Response.json({ error: 'Sesión no válida.' }, { status: 401 }) });
    const { router } = await openConversation();

    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });
});

describe('Conversación (US-06.01, #525): tiempo real', () => {
  it('un mensaje nuevo de esta conversación aparece sin recargar y sin repetirse', async () => {
    const stream = sseResponse();
    const fetchMock = mockApi({ stream: () => stream.response });
    await openConversation();
    // Al abrirse el canal se vuelve a pedir la conversación (una vez).
    await waitFor(() => expect(gets(fetchMock)).toHaveLength(2));
    const incoming = msg('m4', ANA, 'Te dejo el juego completo.', '2026-12-01T18:15:00');

    stream.send(event('b-1', 'c1', incoming));

    expect(await screen.findByText('Te dejo el juego completo.')).toBeInTheDocument();
    // El mismo mensaje otra vez (reconexión, duplicado): no se repite.
    stream.send(event('b-2', 'c1', incoming));
    stream.send(event('b-3', 'c1', msg('m5', ANA, 'Sigo aquí.', '2026-12-01T18:16:00')));
    await screen.findByText('Sigo aquí.');
    expect(screen.getAllByText('Te dejo el juego completo.')).toHaveLength(1);
    // Sin recargar por REST.
    expect(gets(fetchMock)).toHaveLength(2);
  });

  it('ignora los mensajes de otras conversaciones y los datos mal formados', async () => {
    const stream = sseResponse();
    mockApi({ stream: () => stream.response });
    await openConversation();

    stream.send(
      event('b-1', 'otra', msg('x1', ANA, 'De otra conversación', '2026-12-01T18:15:00')),
    );
    stream.send('id: b-2\nevent: mensaje.nuevo\ndata: {"basura":true}\n\n');
    stream.send(event('b-3', 'c1', msg('m6', ANA, 'Este sí', '2026-12-01T18:16:00')));

    await screen.findByText('Este sí');
    expect(screen.queryByText('De otra conversación')).not.toBeInTheDocument();
  });

  it('un «resync» vuelve a pedir la conversación y conserva lo que se está enviando', async () => {
    const stream = sseResponse();
    let finish: (response: Response) => void = () => undefined;
    let messages = CONVERSATION.messages;
    const fetchMock = mockApi({
      stream: () => stream.response,
      conversation: () => Response.json({ ...CONVERSATION, messages }),
      send: () => new Promise<Response>((resolve) => (finish = resolve)),
    });
    await openConversation();
    await waitFor(() => expect(gets(fetchMock)).toHaveLength(2));
    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Pendiente{Enter}');
    messages = [...messages, msg('m9', ANA, 'Llegó mientras tanto', '2026-12-01T18:30:00')];

    stream.send('event: resync\ndata: {}\n\n');

    await screen.findByText('Llegó mientras tanto');
    expect(gets(fetchMock)).toHaveLength(3);
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    expect(screen.getByText('Enviando…')).toBeInTheDocument();
    finish(Response.json(msg('m-new', BRUNO, 'Pendiente', '2026-12-01T18:31:00'), { status: 201 }));
    await waitFor(() => expect(screen.queryByText('Enviando…')).not.toBeInTheDocument());
    expect(screen.getAllByText('Pendiente')).toHaveLength(1);
  });

  it('si la recarga ya trae el mensaje enviado, no se duplica al confirmarse', async () => {
    const stream = sseResponse();
    let finish: (response: Response) => void = () => undefined;
    const saved = msg('m-new', BRUNO, 'Pendiente', '2026-12-01T18:31:00');
    let messages = CONVERSATION.messages;
    mockApi({
      stream: () => stream.response,
      conversation: () => Response.json({ ...CONVERSATION, messages }),
      send: () => new Promise<Response>((resolve) => (finish = resolve)),
    });
    await openConversation();
    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Pendiente{Enter}');
    messages = [...messages, saved];

    stream.send('event: resync\ndata: {}\n\n');
    await waitFor(() => expect(screen.getAllByText('Pendiente').length).toBeGreaterThan(0));
    finish(Response.json(saved, { status: 201 }));

    await waitFor(() => expect(screen.queryByText('Enviando…')).not.toBeInTheDocument());
    expect(screen.getAllByText('Pendiente')).toHaveLength(1);
  });

  it('si el canal falla, consulta cada 5 s y lo dice', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = mockApi({ stream: () => new Response(null, { status: 503 }) });

    renderRoute('/mensajes/c1');
    await screen.findByRole('log');
    await vi.advanceTimersByTimeAsync(3500);

    expect(
      await screen.findByText(/Sin conexión en tiempo real: se actualiza cada 5 s/),
    ).toBeInTheDocument();
    const before = gets(fetchMock).length;
    await vi.advanceTimersByTimeAsync(5100);
    expect(gets(fetchMock).length).toBeGreaterThan(before);
  });
});

describe('Conversación (US-06.01, #525): revisión', () => {
  it('lo que llegó antes de abrirse el canal se recupera al abrirse', async () => {
    const stream = sseResponse();
    let messages = CONVERSATION.messages;
    // La primera carga no lo trae; cuando el canal abre, ya está en el servidor.
    const fetchMock = mockApi({
      stream: () => {
        messages = [...messages, msg('m7', ANA, 'Llegó antes del canal', '2026-12-01T18:40:00')];
        return stream.response;
      },
      conversation: () => Response.json({ ...CONVERSATION, messages }),
    });

    await openConversation();

    expect(await screen.findByText('Llegó antes del canal')).toBeInTheDocument();
    expect(gets(fetchMock).length).toBeGreaterThanOrEqual(2);
  });

  it('al reconectar el canal vuelve a pedir la conversación', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let opens = 0;
    const fetchMock = mockApi({
      stream: () => {
        opens += 1;
        // La primera conexión se corta enseguida; la segunda se mantiene.
        return opens === 1
          ? new Response('retry: 100\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
          : sseResponse().response;
      },
    });

    renderRoute('/mensajes/c1');
    await screen.findByRole('log');
    await vi.advanceTimersByTimeAsync(2000);

    await waitFor(() => expect(opens).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(gets(fetchMock).length).toBeGreaterThanOrEqual(3));
  });

  it('un mensaje enviado no se anuncia dos veces: el listado solo anuncia lo que se añade', async () => {
    mockApi();
    await openConversation();

    expect(screen.getByRole('log')).toHaveAttribute('aria-relevant', 'additions');
  });

  it('un aviso mal formado recarga por REST como red de seguridad', async () => {
    const stream = sseResponse();
    let messages = CONVERSATION.messages;
    const fetchMock = mockApi({
      stream: () => stream.response,
      conversation: () => Response.json({ ...CONVERSATION, messages }),
    });
    await openConversation();
    await waitFor(() => expect(gets(fetchMock)).toHaveLength(2));
    messages = [...messages, msg('m8', ANA, 'Está en el servidor', '2026-12-01T18:50:00')];

    stream.send('id: b-1\nevent: mensaje.nuevo\ndata: {"basura":true}\n\n');

    expect(await screen.findByText('Está en el servidor')).toBeInTheDocument();
    expect(gets(fetchMock)).toHaveLength(3);
  });

  it('el envío se corta a los 15 s: pasa a «Sin enviar» y el texto se conserva', async () => {
    const timeout = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    const fetchMock = mockApi();
    await openConversation();
    // La respuesta del envío no llega nunca: solo acaba cuando se aborta la petición.
    fetchMock.mockImplementation(
      (input, init) =>
        new Promise<Response>((_resolve, reject) => {
          if (String(input).endsWith('/mensajes')) {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('t', 'TimeoutError')),
            );
          } else {
            reject(new TypeError('Failed to fetch'));
          }
        }),
    );

    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');
    expect(screen.getByText('Enviando…')).toBeInTheDocument();
    expect(timeoutSpy).toHaveBeenCalledWith(15_000);
    act(() => timeout.abort());

    expect(await screen.findByText('Sin enviar')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('Hola');
    expect(screen.getByRole('alert')).toHaveTextContent('No hemos podido enviar el mensaje');
  });

  it('si la respuesta del envío se perdió pero el servidor lo guardó, la recarga no lo duplica', async () => {
    const stream = sseResponse();
    let messages = CONVERSATION.messages;
    const fetchMock = mockApi({
      stream: () => stream.response,
      conversation: () => Response.json({ ...CONVERSATION, messages }),
      send: () => Response.json({ error: 'Error.' }, { status: 500 }),
    });
    await openConversation();
    await waitFor(() => expect(gets(fetchMock)).toHaveLength(2));
    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');
    await screen.findByText('Sin enviar');
    messages = [...messages, msg('m-ok', BRUNO, 'Hola', new Date(Date.now() + 1000).toISOString())];

    stream.send('event: resync\ndata: {}\n\n');

    await waitFor(() => expect(screen.queryByText('Sin enviar')).not.toBeInTheDocument());
    expect(within(screen.getByRole('log')).getAllByText('Hola')).toHaveLength(1);
  });
});

describe('Conversación (US-06.01, #525): desplazamiento', () => {
  // jsdom no calcula el diseño: se fijan las medidas del listado a mano.
  function setScroll(log: HTMLElement, scrollTop: number) {
    Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(log, 'clientHeight', { configurable: true, value: 300 });
    log.scrollTop = scrollTop;
    fireEvent.scroll(log);
  }

  it('al cargar y al recibir un mensaje estando abajo, baja hasta el final', async () => {
    const stream = sseResponse();
    mockApi({ stream: () => stream.response });
    await openConversation();
    const log = screen.getByRole('log');
    Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(log, 'clientHeight', { configurable: true, value: 300 });

    stream.send(event('b-1', 'c1', msg('m4', ANA, 'Nuevo', '2026-12-01T18:15:00')));
    await screen.findByText('Nuevo');

    expect(log.scrollTop).toBe(1000);
    expect(screen.queryByRole('button', { name: 'Mensajes nuevos' })).not.toBeInTheDocument();
  });

  it('si se estaba leyendo más arriba no se tira de la vista: sale «Mensajes nuevos»', async () => {
    const stream = sseResponse();
    mockApi({ stream: () => stream.response });
    await openConversation();
    const log = screen.getByRole('log');
    setScroll(log, 100);

    stream.send(event('b-1', 'c1', msg('m4', ANA, 'Nuevo', '2026-12-01T18:15:00')));
    await screen.findByText('Nuevo');

    expect(log.scrollTop).toBe(100);
    const pill = await screen.findByRole('button', { name: 'Mensajes nuevos' });

    await userEvent.click(pill);

    expect(log.scrollTop).toBe(1000);
    expect(screen.queryByRole('button', { name: 'Mensajes nuevos' })).not.toBeInTheDocument();
  });

  it('el aviso desaparece al volver abajo a mano', async () => {
    const stream = sseResponse();
    mockApi({ stream: () => stream.response });
    await openConversation();
    const log = screen.getByRole('log');
    setScroll(log, 100);
    stream.send(event('b-1', 'c1', msg('m4', ANA, 'Nuevo', '2026-12-01T18:15:00')));
    await screen.findByRole('button', { name: 'Mensajes nuevos' });

    act(() => setScroll(log, 700));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Mensajes nuevos' })).not.toBeInTheDocument(),
    );
  });

  it('al enviar uno propio baja aunque se estuviera leyendo más arriba', async () => {
    mockApi();
    await openConversation();
    const log = screen.getByRole('log');
    setScroll(log, 100);

    await userEvent.type(screen.getByRole('textbox', { name: 'Mensaje' }), 'Hola{Enter}');
    await screen.findByText('Hola');

    expect(log.scrollTop).toBe(1000);
  });

  it('baja siempre de golpe (sin animación): el desplazamiento propio no se confunde con leer arriba', async () => {
    const stream = sseResponse();
    mockApi({ stream: () => stream.response });
    await openConversation();
    const log = screen.getByRole('log');
    const behaviors: string[] = [];
    let top = 0;
    Object.defineProperty(log, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        behaviors.push(log.style.scrollBehavior);
        top = value;
      },
    });
    Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 1000 });

    stream.send(event('b-1', 'c1', msg('m4', ANA, 'Nuevo', '2026-12-01T18:15:00')));
    await screen.findByText('Nuevo');

    expect(behaviors.length).toBeGreaterThan(0);
    expect(behaviors.every((behavior) => behavior === 'auto')).toBe(true);
    expect(log.style.scrollBehavior).toBe('');
  });
});
