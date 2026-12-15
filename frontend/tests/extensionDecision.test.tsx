// Tarea #782: aceptar o rechazar una ampliación en «Recibidas» (US-04.10, #590). Generado con asistencia de IA – revisado por Max, 14/12/2026
// Criterios de #590 contra el contrato de la API (#781), con la API simulada. Wireframe:
// docs/wireframes/US-04.10-responder-ampliacion.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExtensionDecision } from '../src/components/ExtensionDecision';
import { AuthProvider } from '../src/context/AuthContext';
import type { Reservation } from '../src/services/reservationService';
import { renderRoute } from './renderRoute';

const ANA = {
  token: 'token-de-ana',
  expiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: 'u1', username: 'ana', email: 'ana@rentit.test', role: 'user' },
};

const TITLE = 'Cámara réflex Canon EOS';

const PENDING = {
  id: 'e1',
  previousEndDate: '2026-12-14',
  newEndDate: '2026-12-16',
  extraDays: 2,
  amount: '24.00',
  status: 'pending' as const,
  expiresAt: '2026-12-15T09:30:00.000Z',
  createdAt: '2026-12-13T09:30:00.000Z',
  respondedAt: null,
};

function rental(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'r1',
    item: { id: 'item-1', title: TITLE, dailyPrice: '12.00' },
    startDate: '2026-12-12',
    endDate: '2026-12-14',
    totalPrice: '36.00',
    status: 'in_progress',
    renter: { id: 'u2', username: 'bruno' },
    owner: { id: 'u1', username: 'ana' },
    createdAt: '2026-12-10T12:00:00.000Z',
    myRating: null,
    receivedRating: null,
    extension: PENDING,
    canRequestExtension: false,
    ...overrides,
  };
}

const ACCEPTED = rental({
  endDate: '2026-12-16',
  totalPrice: '60.00',
  extension: { ...PENDING, status: 'accepted', respondedAt: '2026-12-13T10:05:00.000Z' },
});
const REJECTED = rental({
  extension: { ...PENDING, status: 'rejected', respondedAt: '2026-12-13T10:05:00.000Z' },
});

function renderDecision(
  reservation = rental(),
  props: { onDecided?: (updated: Reservation) => void; onOutdated?: () => void } = {},
) {
  localStorage.setItem('rentit.session', JSON.stringify(ANA));
  return render(
    <AuthProvider>
      <ExtensionDecision
        reservation={reservation}
        onDecided={props.onDecided ?? vi.fn()}
        onOutdated={props.onOutdated}
      />
    </AuthProvider>,
  );
}

function mockPost(reply: () => Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => reply());
}

const ACCEPT = { name: 'Aceptar ampliación' };
const REJECT = { name: 'Rechazar ampliación' };

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ExtensionDecision (US-04.10, #590)', () => {
  it('enseña quién pide qué, el plazo y las dos acciones con la ampliación pendiente', () => {
    renderDecision();

    expect(
      screen.getByText('bruno pide quedárselo hasta el 16 de diciembre de 2026 · 24,00 € más'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Responde antes del 15 de diciembre a las \d\d:\d\d: si no, caduca\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', ACCEPT)).toBeInTheDocument();
    expect(screen.getByRole('button', REJECT)).toBeInTheDocument();
  });

  it.each(['accepted', 'rejected', 'expired'] as const)(
    'no enseña nada con la ampliación %s',
    (status) => {
      renderDecision(rental({ extension: { ...PENDING, status } }));

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    },
  );

  it('no enseña nada sin ampliación', () => {
    renderDecision(rental({ extension: null }));

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('pide confirmar antes de aceptar y «Volver» no envía nada', async () => {
    const fetchMock = mockPost(() => Response.json(ACCEPTED));
    const user = userEvent.setup();
    renderDecision();

    await user.click(screen.getByRole('button', ACCEPT));
    const dialog = screen.getByRole('dialog', { name: '¿Aceptar la ampliación?' });
    expect(dialog).toHaveTextContent(
      `bruno se quedará ${TITLE} hasta el 16 de diciembre de 2026 y se le cobrarán 24,00 €.`,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('acepta, envía el token, entrega la reserva y dice que se ha cobrado', async () => {
    const fetchMock = mockPost(() => Response.json(ACCEPTED));
    const onDecided = vi.fn();
    const user = userEvent.setup();
    renderDecision(rental(), { onDecided });

    await user.click(screen.getByRole('button', ACCEPT));
    await user.click(screen.getByRole('button', { name: 'Sí, aceptar' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Has aceptado la ampliación. Se ha cobrado el importe.',
    );
    expect(onDecided).toHaveBeenCalledWith(ACCEPTED);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://localhost:3000/api/reservas/r1/ampliacion/aceptar');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-ana');
    expect(screen.queryByRole('button', ACCEPT)).not.toBeInTheDocument();
  });

  it('rechaza tras confirmar y dice que se ha liberado el importe', async () => {
    const fetchMock = mockPost(() => Response.json(REJECTED));
    const onDecided = vi.fn();
    const user = userEvent.setup();
    renderDecision(rental(), { onDecided });

    await user.click(screen.getByRole('button', REJECT));
    const dialog = screen.getByRole('dialog', { name: '¿Rechazar la ampliación?' });
    expect(dialog).toHaveTextContent(
      'Se liberará el importe bloqueado y bruno tendrá que devolverlo el 14 de diciembre de 2026.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Sí, rechazar' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Has rechazado la ampliación. Se ha liberado el importe bloqueado.',
    );
    expect(onDecided).toHaveBeenCalledWith(REJECTED);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:3000/api/reservas/r1/ampliacion/rechazar',
    );
  });

  it('mientras envía, el botón dice «Aceptando…» y no se puede repetir', async () => {
    let finish: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((resolve) => (finish = resolve)),
    );
    const user = userEvent.setup();
    renderDecision();

    await user.click(screen.getByRole('button', ACCEPT));
    await user.click(screen.getByRole('button', { name: 'Sí, aceptar' }));

    expect(screen.getByRole('button', { name: 'Aceptando…' })).toBeDisabled();
    finish(Response.json(ACCEPTED));
    await screen.findByRole('status');
  });

  it('mientras rechaza, el botón dice «Rechazando…»', async () => {
    let finish: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((resolve) => (finish = resolve)),
    );
    const user = userEvent.setup();
    renderDecision();

    await user.click(screen.getByRole('button', REJECT));
    await user.click(screen.getByRole('button', { name: 'Sí, rechazar' }));

    expect(screen.getByRole('button', { name: 'Rechazando…' })).toBeDisabled();
    finish(Response.json(REJECTED));
    await screen.findByRole('status');
  });

  it.each([
    [ACCEPT, 'No se ha podido cobrar la ampliación. Inténtalo de nuevo.', 'Sí, aceptar'],
    [REJECT, 'No se ha podido liberar el importe bloqueado. Inténtalo de nuevo.', 'Sí, rechazar'],
  ])('con un 502 enseña el mensaje y los botones siguen (%#)', async (action, message, confirm) => {
    mockPost(() => Response.json({ error: message }, { status: 502 }));
    const onDecided = vi.fn();
    const user = userEvent.setup();
    renderDecision(rental(), { onDecided });

    await user.click(screen.getByRole('button', action));
    await user.click(screen.getByRole('button', { name: confirm }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', ACCEPT)).toBeEnabled();
    expect(screen.getByRole('button', REJECT)).toBeEnabled();
    expect(onDecided).not.toHaveBeenCalled();
  });

  it('con un 409 «endDate» (otra reserva ocupa los días) oculta «Aceptar ampliación» y deja rechazar', async () => {
    mockPost(() =>
      Response.json(
        { error: 'El objeto no está disponible en esas fechas.', field: 'endDate' },
        { status: 409 },
      ),
    );
    const onOutdated = vi.fn();
    const user = userEvent.setup();
    renderDecision(rental(), { onOutdated });

    await user.click(screen.getByRole('button', ACCEPT));
    await user.click(screen.getByRole('button', { name: 'Sí, aceptar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El objeto no está disponible en esas fechas.',
    );
    expect(screen.queryByRole('button', ACCEPT)).not.toBeInTheDocument();
    expect(screen.getByRole('button', REJECT)).toBeInTheDocument();
    expect(onOutdated).not.toHaveBeenCalled();
  });

  it('con un 409 sin campo enseña el mensaje y pide recargar la lista', async () => {
    mockPost(() =>
      Response.json(
        { error: 'No hay ninguna ampliación pendiente en este alquiler.' },
        { status: 409 },
      ),
    );
    const onOutdated = vi.fn();
    const user = userEvent.setup();
    renderDecision(rental(), { onOutdated });

    await user.click(screen.getByRole('button', REJECT));
    await user.click(screen.getByRole('button', { name: 'Sí, rechazar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No hay ninguna ampliación pendiente en este alquiler.',
    );
    expect(onOutdated).toHaveBeenCalledTimes(1);
  });

  it('con un 401 cierra la sesión', async () => {
    mockPost(() => Response.json({ error: 'Sesión no válida.' }, { status: 401 }));
    const user = userEvent.setup();
    renderDecision();

    await user.click(screen.getByRole('button', ACCEPT));
    await user.click(screen.getByRole('button', { name: 'Sí, aceptar' }));

    await waitFor(() => expect(localStorage.getItem('rentit.session')).toBeNull());
  });

  it('un error de red enseña el aviso inesperado y se puede reintentar', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('boom'));
    const user = userEvent.setup();
    renderDecision();

    await user.click(screen.getByRole('button', ACCEPT));
    await user.click(screen.getByRole('button', { name: 'Sí, aceptar' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', ACCEPT)).toBeEnabled();
  });
});

describe('«Mis solicitudes» con una ampliación pendiente (US-04.10, #590)', () => {
  function mockList(list: { sent: Reservation[]; received: Reservation[] }) {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === 'GET' && url.endsWith('/usuarios/me/reservas')) {
        return Response.json(list);
      }
      if (url.endsWith('/reservas/r1/ampliacion/aceptar')) return Response.json(ACCEPTED);
      throw new Error(`Petición inesperada: ${url}`);
    });
  }

  beforeEach(() => localStorage.setItem('rentit.session', JSON.stringify(ANA)));

  it('el propietario ve las acciones en «Recibidas» y al aceptar la tarjeta enseña la fecha nueva', async () => {
    mockList({ sent: [], received: [rental()] });
    const user = userEvent.setup();
    renderRoute('/mis-solicitudes?pestana=recibidas&solicitud=r1');

    const detail = await screen.findByRole('region', { name: 'Solicitud elegida' });
    await user.click(within(detail).getByRole('button', ACCEPT));
    await user.click(screen.getByRole('button', { name: 'Sí, aceptar' }));

    expect(await within(detail).findByRole('status')).toHaveTextContent(
      'Has aceptado la ampliación.',
    );
    expect(within(detail).getByText(/16 de diciembre de 2026/)).toBeInTheDocument();
  });

  it('el arrendatario no ve las acciones de responder en «Enviadas»', async () => {
    mockList({ sent: [rental({ renter: { id: 'u1', username: 'ana' } })], received: [] });
    renderRoute('/mis-solicitudes?pestana=enviadas&solicitud=r1');

    await screen.findByRole('region', { name: 'Solicitud elegida' });
    expect(screen.queryByRole('button', ACCEPT)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', REJECT)).not.toBeInTheDocument();
  });
});
