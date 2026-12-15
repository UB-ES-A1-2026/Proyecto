// La campana de la cabecera (US-06.03, #71; tarea #481).
// Generado con asistencia de IA (Claude) – pendiente de revisión
// Mejora #717: lista compacta. Generado con asistencia de IA – revisado por Max, 13/12/2026
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  MyNotifications,
  Notification,
  NotificationType,
} from '../src/services/notificationService';
import { Icon, type IconName } from '../src/components/Icon';
import { renderRoute } from './renderRoute';
import { apiTracking, sseResponse, tracking } from './trackingFixtures';

// setup.ts la quita de los demás tests.
vi.unmock('../src/components/NotificationBell');

const SESSION = {
  token: 'token-de-prueba',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u2', username: 'bruno', email: 'bruno@rentit.test', role: 'user' },
};

function notification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 'n1',
    type: 'request_accepted',
    message: 'Han aceptado tu solicitud de Taladro percutor Bosch',
    read: false,
    createdAt: '2026-12-02T09:20:00.000Z',
    link: '/mis-solicitudes?pestana=enviadas&solicitud=r1',
    ...overrides,
  };
}

const DELIVERY = notification({
  id: 'n2',
  type: 'delivery_status',
  message: 'El rider ha recogido Hidrolimpiadora Kärcher',
  createdAt: '2026-12-02T08:45:00.000Z',
  link: '/entregas/r1',
});
const READ = notification({
  id: 'n3',
  type: 'request_received',
  message: 'marta te ha enviado una solicitud de Proyector Full HD',
  createdAt: '2026-11-25T08:30:00.000Z',
  read: true,
});

// La marca de una fila. Los SVG se incrustan como data URI: se compara con el que genera <Icon>.
function markOf(link: HTMLElement): string {
  const icon = link.querySelector<HTMLElement>('.notification-mark .icon');
  expect(icon).toHaveAttribute('aria-hidden', 'true');
  return icon!.style.getPropertyValue('--icon-url');
}

function iconUrl(name: IconName): string {
  const { container, unmount } = render(<Icon name={name} />);
  const url = container.querySelector<HTMLElement>('.icon')!.style.getPropertyValue('--icon-url');
  unmount();
  return url;
}

const NO_PHOTOS = { photos: [], confirmedAt: null, canEdit: false };

// Simula la API: las notificaciones, el canal y las pantallas a las que llevan.
function mockApi(
  list: () => MyNotifications | Response,
  mark: () => Response = () => new Response(null, { status: 204 }),
  stream: () => Response = () => sseResponse().response,
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/eventos/stream')) return stream();
    if (url.includes('/notificaciones/') && init?.method === 'PATCH') return mark();
    if (url.endsWith('/notificaciones')) {
      const reply = list();
      return reply instanceof Response ? reply : Response.json(reply);
    }
    // «Ver entrega» también pide las fotos del estado (US-09.02 y US-09.03): aquí, ninguna.
    if (url.includes('/fotos')) return Response.json({ delivery: NO_PHOTOS });
    if (url.includes('/entregas/')) return Response.json(apiTracking(tracking()));
    return Response.json({ sent: [], received: [] });
  });
}

function calls(fetchMock: ReturnType<typeof mockApi>, ending: string) {
  return fetchMock.mock.calls.filter(([url]) => String(url).endsWith(ending));
}

beforeEach(() => localStorage.setItem('rentit.session', JSON.stringify(SESSION)));

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('Campana de notificaciones (US-06.03)', () => {
  it('sin sesión no hay campana', () => {
    localStorage.clear();
    mockApi(() => ({ unreadCount: 0, notifications: [] }));

    renderRoute('/ayuda');

    expect(screen.queryByRole('button', { name: /Notificaciones/ })).not.toBeInTheDocument();
  });

  it('enseña cuántas hay sin leer, y sin número si son 0', async () => {
    let unreadCount = 3;
    mockApi(() => ({ unreadCount, notifications: [] }));

    const { unmount } = renderRoute('/ayuda');
    const bell = await screen.findByRole('button', { name: 'Notificaciones, 3 sin leer' });
    expect(bell).toHaveTextContent('3');
    unmount();

    unreadCount = 0;
    const user = userEvent.setup();
    renderRoute('/ayuda');
    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));
    expect(await screen.findByText('No tienes notificaciones.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Notificaciones' })).toHaveTextContent('');
  });

  it('con más de 99 sin leer, sale «99+»', async () => {
    mockApi(() => ({ unreadCount: 120, notifications: [] }));

    renderRoute('/ayuda');

    expect(
      await screen.findByRole('button', { name: 'Notificaciones, 120 sin leer' }),
    ).toHaveTextContent('99+');
  });

  it('al pulsarla se ve la lista en dos secciones, nuevas y leídas, en el orden de la API', async () => {
    // La hora relativa se calcula con la de ahora: se fija a 5 min después del primer aviso.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T09:25:00.000Z'));
    const user = userEvent.setup();
    const olderUnread = notification({
      id: 'n4',
      type: 'rating_received',
      message: 'ana te ha valorado',
      createdAt: '2026-12-01T09:00:00.000Z',
      link: '/ayuda',
    });
    mockApi(() => ({
      unreadCount: 3,
      notifications: [notification(), DELIVERY, READ, olderUnread],
    }));

    renderRoute('/ayuda');
    const bell = await screen.findByRole('button', { name: 'Notificaciones, 3 sin leer' });
    expect(bell).toHaveAttribute('aria-expanded', 'false');
    await user.click(bell);

    expect(bell).toHaveAttribute('aria-expanded', 'true');
    const texts = (name: string) =>
      within(screen.getByRole('list', { name }))
        .getAllByRole('link')
        .map((link) => link.textContent);
    // Cada fila: título según el tipo, el texto de la API y la hora relativa.
    expect(texts('Nuevas')).toEqual([
      'Solicitud aceptada Han aceptado tu solicitud de Taladro percutor Bosch hace 5 min',
      'Entrega El rider ha recogido Hidrolimpiadora Kärcher hace 40 min',
      'Nueva valoración ana te ha valorado ayer',
    ]);
    expect(texts('Leídas')).toEqual([
      'Nueva solicitud marta te ha enviado una solicitud de Proyector Full HD 25 nov.',
    ]);
  });

  it('cada fila lleva la marca de su tipo, la hora con su fecha y, si no está leída, se distingue', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T09:25:00.000Z'));
    const user = userEvent.setup();
    mockApi(() => ({ unreadCount: 1, notifications: [notification(), READ] }));

    renderRoute('/ayuda');
    await user.click(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }));

    const unread = screen.getByRole('link', { name: /Han aceptado tu solicitud/ });
    expect(unread).toHaveClass('notification', 'is-unread');
    expect(unread.querySelector('.notification-title')).toHaveTextContent('Solicitud aceptada');
    // La marca y el punto son decorativos: el lector de pantalla ya tiene la sección «Nuevas».
    expect(markOf(unread)).toBe(iconUrl('check_circle'));
    expect(unread.querySelector('.notification-dot')).toHaveAttribute('aria-hidden', 'true');
    const time = within(unread).getByText('hace 5 min');
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('dateTime', '2026-12-02T09:20:00.000Z');
    expect(time).toHaveAttribute('title', expect.stringMatching(/^02\/12\/2026, \d{2}:20$/));

    const read = screen.getByRole('link', { name: /marta te ha enviado/ });
    expect(read).toHaveClass('notification');
    expect(read).not.toHaveClass('is-unread');
    expect(read.querySelector('.notification-title')).toHaveTextContent('Nueva solicitud');
    expect(markOf(read)).toBe(iconUrl('mail'));
    expect(read.querySelector('.notification-dot')).toBeNull();
  });

  it('con la lista abierta, la hora relativa se pone al día cada minuto y el texto entero sale al pasar el ratón', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-02T09:25:00.000Z'));
    mockApi(() => ({ unreadCount: 1, notifications: [notification()] }));

    renderRoute('/ayuda');
    fireEvent.click(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    const row = await screen.findByRole('link', { name: /Han aceptado tu solicitud/ });
    expect(within(row).getByText('hace 5 min')).toBeInTheDocument();
    expect(row.querySelector('.notification-message')).toHaveAttribute(
      'title',
      'Han aceptado tu solicitud de Taladro percutor Bosch',
    );

    // Dos minutos después (el reloj falso también avanza la fecha): dos repasos.
    act(() => {
      vi.advanceTimersByTime(120_000);
    });

    expect(within(row).getByText('hace 7 min')).toBeInTheDocument();
  });

  it('un tipo que la web aún no conoce sale como «Aviso», con la campana', async () => {
    const user = userEvent.setup();
    const unknown = { ...READ, type: 'tipo_nuevo' as NotificationType, message: 'Algo ha pasado' };
    mockApi(() => ({ unreadCount: 0, notifications: [unknown] }));

    renderRoute('/ayuda');
    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));

    const link = await screen.findByRole('link', { name: /^Aviso Algo ha pasado/ });
    expect(link.querySelector('.notification-title')).toHaveTextContent('Aviso');
    expect(markOf(link)).toBe(iconUrl('notifications'));
  });

  it('una sección sin notificaciones no sale', async () => {
    const user = userEvent.setup();
    mockApi(() => ({ unreadCount: 0, notifications: [READ] }));

    renderRoute('/ayuda');
    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));

    expect(await screen.findByRole('list', { name: 'Leídas' })).toBeVisible();
    expect(screen.queryByText('Nuevas')).not.toBeInTheDocument();
  });

  it('se cierra con Esc, al pulsar fuera y con la propia campana', async () => {
    const user = userEvent.setup();
    mockApi(() => ({ unreadCount: 0, notifications: [] }));
    renderRoute('/ayuda');
    const bell = screen.getByRole('button', { name: 'Notificaciones' });
    const panel = () => screen.queryByRole('region', { name: 'Notificaciones' });

    await user.click(bell);
    expect(panel()).toBeVisible();
    await user.keyboard('{Escape}');
    expect(panel()).not.toBeInTheDocument();
    expect(bell).toHaveFocus();

    await user.click(bell);
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(panel()).not.toBeInTheDocument();

    await user.click(bell);
    await user.click(bell);
    expect(panel()).not.toBeInTheDocument();
  });

  it('se cierra al salir con el tabulador', async () => {
    const user = userEvent.setup();
    mockApi(() => ({ unreadCount: 0, notifications: [] }));
    renderRoute('/ayuda');

    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));
    await user.tab();

    expect(screen.queryByRole('region', { name: 'Notificaciones' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ayuda' })).toHaveFocus();
  });

  it('al pulsar una, se marca como leída, baja el número y va a su pantalla', async () => {
    const user = userEvent.setup();
    let read = false;
    const fetchMock = mockApi(
      () => ({ unreadCount: read ? 1 : 2, notifications: [notification(), { ...DELIVERY, read }] }),
      () => {
        read = true;
        return new Response(null, { status: 204 });
      },
    );

    const { router } = renderRoute('/ayuda');
    await user.click(await screen.findByRole('button', { name: 'Notificaciones, 2 sin leer' }));
    await user.click(screen.getByRole('link', { name: /El rider ha recogido/ }));

    expect(router.state.location.pathname).toBe('/entregas/r1');
    expect(screen.queryByRole('region', { name: 'Notificaciones' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' })).toBeVisible();
    const [[, init]] = calls(fetchMock, '/notificaciones/n2/leida');
    expect(init?.method).toBe('PATCH');
  });

  it('una ya leída también lleva a su pantalla, sin volver a marcarla', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi(() => ({ unreadCount: 0, notifications: [READ] }));

    const { router } = renderRoute('/ayuda');
    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));
    await user.click(await screen.findByRole('link', { name: /marta te ha enviado/ }));

    expect(router.state.location.pathname).toBe('/mis-solicitudes');
    expect(router.state.location.search).toBe('?pestana=enviadas&solicitud=r1');
    expect(calls(fetchMock, '/leida')).toHaveLength(0);
  });

  it('si no se puede marcar, va igualmente y el número vuelve al de la API', async () => {
    const user = userEvent.setup();
    let answer: ((response: Response) => void) | undefined;
    const fetchMock = mockApi(() => ({ unreadCount: 1, notifications: [DELIVERY] }));
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input, init) =>
      String(input).endsWith('/leida')
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : original(input, init),
    );

    const { router } = renderRoute('/ayuda');
    await user.click(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    await user.click(screen.getByRole('link', { name: /El rider ha recogido/ }));
    expect(router.state.location.pathname).toBe('/entregas/r1');
    expect(screen.getByRole('button', { name: 'Notificaciones' })).toHaveTextContent('');

    act(() => answer?.(Response.json({ error: 'Ha ocurrido un error.' }, { status: 500 })));
    expect(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' })).toBeVisible();
  });

  it('si falla la carga, lo dice al abrirla y deja reintentar', async () => {
    const user = userEvent.setup();
    let works = false;
    mockApi(() =>
      works
        ? { unreadCount: 1, notifications: [notification()] }
        : Response.json({ error: 'Ha ocurrido un error.' }, { status: 500 }),
    );

    renderRoute('/ayuda');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus notificaciones.',
    );

    works = true;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: /Han aceptado tu solicitud/ })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('si falla la carga y el canal conecta después, la pide otra vez sola', async () => {
    let works = false;
    let connect: ((response: Response) => void) | undefined;
    const fetchMock = mockApi(() =>
      works
        ? { unreadCount: 1, notifications: [notification()] }
        : Response.json({ error: 'Ha ocurrido un error.' }, { status: 500 }),
    );
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input, init) =>
      String(input).endsWith('/eventos/stream')
        ? new Promise((resolve) => {
            connect = resolve;
          })
        : original(input, init),
    );

    renderRoute('/ayuda');
    await waitFor(() => expect(calls(fetchMock, '/notificaciones')).toHaveLength(1));
    works = true;
    await act(async () => connect?.(sseResponse().response));

    expect(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' })).toBeVisible();
  });

  it('mientras la carga falla, se reintenta cada 30 s', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let works = false;
    mockApi(
      () =>
        works
          ? { unreadCount: 1, notifications: [notification()] }
          : Response.json({ error: 'Ha ocurrido un error.' }, { status: 500 }),
      undefined,
      // El canal no llega a conectar.
      () => new Response(null, { status: 503 }),
    );

    renderRoute('/ayuda');
    await act(async () => Promise.resolve());
    await waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
    works = true;
    await act(async () => vi.advanceTimersByTime(30_000));

    expect(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' })).toBeVisible();
  });

  it('si falla al refrescar, la lista que había sigue y el error sale encima', async () => {
    const user = userEvent.setup();
    const sse = sseResponse();
    let works = true;
    mockApi(
      () =>
        works
          ? { unreadCount: 1, notifications: [notification()] }
          : Response.json({ error: 'Ha ocurrido un error.' }, { status: 500 }),
      undefined,
      () => sse.response,
    );

    renderRoute('/ayuda');
    await user.click(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    works = false;
    act(() => sse.send('event: notificacion.nueva\ndata: {}\n\n'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hemos podido cargar tus notificaciones.',
    );
    expect(screen.getByRole('link', { name: /Han aceptado tu solicitud/ })).toBeVisible();
  });

  it('si llega otra mientras se marca una, esa no vuelve a contar como sin leer', async () => {
    const user = userEvent.setup();
    const sse = sseResponse();
    let list: MyNotifications = { unreadCount: 1, notifications: [DELIVERY] };
    const fetchMock = mockApi(
      () => list,
      undefined,
      () => sse.response,
    );
    const original = fetchMock.getMockImplementation()!;
    let answer: ((response: Response) => void) | undefined;
    fetchMock.mockImplementation((input, init) =>
      String(input).endsWith('/leida')
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : original(input, init),
    );

    renderRoute('/ayuda');
    await user.click(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    await user.click(screen.getByRole('link', { name: /El rider ha recogido/ }));

    // La API aún no la ha marcado: la devuelve sin leer junto con la nueva.
    list = { unreadCount: 2, notifications: [notification(), DELIVERY] };
    act(() => sse.send('event: notificacion.nueva\ndata: {}\n\n'));
    expect(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Notificaciones, 2 sin leer' })).toBeNull();

    list = { unreadCount: 1, notifications: [notification(), { ...DELIVERY, read: true }] };
    await act(async () => answer?.(new Response(null, { status: 204 })));
    expect(screen.getByRole('button', { name: 'Notificaciones, 1 sin leer' })).toBeVisible();
  });

  it('si la sesión ha caducado al marcar una, se cierra la sesión', async () => {
    const user = userEvent.setup();
    mockApi(
      () => ({ unreadCount: 1, notifications: [DELIVERY] }),
      () => Response.json({ error: 'No autorizado' }, { status: 401 }),
    );

    renderRoute('/ayuda');
    await user.click(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    await user.click(screen.getByRole('link', { name: /El rider ha recogido/ }));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });

  // Mejora #755: la lista se cierra y el foco no se pierde; como la notificación lleva a otra
  // página, el foco acaba en el contenido de la página nueva (antes se quedaba en la campana).
  it('al pulsar una, el foco no se pierde y acaba en el contenido de la página nueva', async () => {
    const user = userEvent.setup();
    mockApi(() => ({ unreadCount: 0, notifications: [READ] }));

    renderRoute('/ayuda');
    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));
    await user.click(await screen.findByRole('link', { name: /marta te ha enviado/ }));

    expect(screen.getByRole('main')).toHaveFocus();
  });

  it.each(['https://otra.web/', '//otra.web', 'otra'])(
    'un enlace que no es de la web (%s) lleva a «Mis solicitudes»',
    async (link) => {
      const user = userEvent.setup();
      mockApi(() => ({ unreadCount: 0, notifications: [{ ...READ, link }] }));

      renderRoute('/ayuda');
      await user.click(screen.getByRole('button', { name: 'Notificaciones' }));

      expect(await screen.findByRole('link', { name: /marta te ha enviado/ })).toHaveAttribute(
        'href',
        '/mis-solicitudes',
      );
    },
  );

  it('en el panel de administración no hay campana ni se piden sus notificaciones', async () => {
    localStorage.setItem(
      'rentit.session',
      JSON.stringify({ ...SESSION, user: { ...SESSION.user, role: 'admin' } }),
    );
    const fetchMock = mockApi(() => ({ unreadCount: 3, notifications: [] }));

    renderRoute('/admin/solicitudes');

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Notificaciones/ })).not.toBeInTheDocument();
    expect(calls(fetchMock, '/notificaciones')).toHaveLength(0);
    expect(calls(fetchMock, '/eventos/stream')).toHaveLength(0);
  });

  it('con la sesión caducada se cierra la sesión', async () => {
    mockApi(() => Response.json({ error: 'No autorizado' }, { status: 401 }));

    renderRoute('/ayuda');

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Notificaciones/ })).not.toBeInTheDocument(),
    );
    expect(localStorage.getItem('rentit.session')).toBeNull();
  });

  it('una nueva cambia el número y sale arriba sin recargar', async () => {
    const user = userEvent.setup();
    const sse = sseResponse();
    let list: MyNotifications = { unreadCount: 1, notifications: [DELIVERY] };
    mockApi(
      () => list,
      undefined,
      () => sse.response,
    );

    renderRoute('/ayuda');
    await user.click(await screen.findByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    list = { unreadCount: 2, notifications: [notification(), DELIVERY] };
    act(() => sse.send('event: notificacion.nueva\ndata: {"unreadCount":2}\n\n'));

    expect(await screen.findByRole('button', { name: 'Notificaciones, 2 sin leer' })).toBeVisible();
    const links = within(screen.getByRole('region', { name: 'Notificaciones' })).getAllByRole(
      'link',
    );
    expect(links[0]).toHaveTextContent('Han aceptado tu solicitud');
  });

  it('en «Ver entrega» comparte la conexión con el seguimiento: solo se abre una', async () => {
    const sse = sseResponse();
    let status: 'assigned' | 'picked_up' = 'assigned';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/eventos/stream')) return sse.response;
      if (url.endsWith('/notificaciones')) {
        return Response.json({ unreadCount: 0, notifications: [] });
      }
      return Response.json(
        apiTracking(tracking({ role: 'rider', deliveryStatus: status, deliveryCode: null })),
      );
    });

    renderRoute('/entregas/r1');
    expect(await screen.findByText('● Actualizado al momento')).toBeVisible();
    expect(calls(fetchMock, '/eventos/stream')).toHaveLength(1);

    status = 'picked_up';
    act(() => sse.send('event: entrega.estado\ndata: {"reservationId":"r1"}\n\n'));
    expect(await screen.findByRole('button', { name: 'Marcar como En camino' })).toBeVisible();
    // Un cambio de la entrega no es una notificación: la campana no la vuelve a pedir.
    expect(calls(fetchMock, '/notificaciones')).toHaveLength(1);
  });
});
