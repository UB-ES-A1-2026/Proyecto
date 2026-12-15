// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 01/12/2026
// notify (US-06.03, #71): publica cada aviso en el canal de tiempo real de quien lo recibe, con
// su número de no leídas, y si guardar falla no lanza nada (la acción que avisa no puede fallar).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  countUnreadNotifications,
  insertNotifications,
} from '../../src/repositories/notificationRepository.js';
import { notify } from '../../src/services/notificationService.js';
import { publish } from '../../src/services/realtimeService.js';

vi.mock('../../src/repositories/notificationRepository.js', () => ({
  insertNotifications: vi.fn(),
  countUnreadNotifications: vi.fn(),
  findLatestNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
}));
vi.mock('../../src/services/realtimeService.js', () => ({
  publish: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
});

const createdAt = new Date('2026-12-01T10:20:00Z');

describe('notify', () => {
  it('sin avisos no guarda ni publica nada', async () => {
    await notify([]);

    expect(insertNotifications).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('publica «notificacion.nueva» solo a quien la recibe, con su número de no leídas', async () => {
    vi.mocked(insertNotifications).mockResolvedValue([
      {
        id: 'n1',
        userId: 'ana',
        type: 'request_received',
        message: 'bruno te ha enviado una solicitud de Taladro',
        read: false,
        createdAt,
        reservationId: 'r1',
        reservation: { renterId: 'bruno' },
      },
    ]);
    vi.mocked(countUnreadNotifications).mockResolvedValue(3);

    await notify([
      {
        userId: 'ana',
        type: 'request_received',
        message: 'bruno te ha enviado una solicitud de Taladro',
        reservationId: 'r1',
      },
    ]);

    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(['ana'], 'notificacion.nueva', {
      unreadCount: 3,
      notification: {
        id: 'n1',
        type: 'request_received',
        message: 'bruno te ha enviado una solicitud de Taladro',
        read: false,
        createdAt,
        reservationId: 'r1',
        link: '/mis-solicitudes?pestana=recibidas&solicitud=r1',
      },
    });
  });

  it('si no se pueden guardar, lo registra y no lanza', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    vi.mocked(insertNotifications).mockRejectedValue(new Error('BD caída'));

    await expect(
      notify([{ userId: 'ana', type: 'request_received', message: 'x' }]),
    ).resolves.toBe(false);

    expect(publish).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      'No se han podido crear las notificaciones:',
      'BD caída',
    );
    consoleError.mockRestore();
  });

  it('si falla el aviso en tiempo real de uno, los demás lo reciben igual', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const stored = (userId: string, id: string) => ({
      id,
      userId,
      type: 'request_rejected' as const,
      message: 'Han rechazado tu solicitud de Taladro',
      read: false,
      createdAt,
      reservationId: null,
      reservation: null,
    });
    vi.mocked(insertNotifications).mockResolvedValue([
      stored('bruno', 'n1'),
      stored('carla', 'n2'),
    ]);
    vi.mocked(countUnreadNotifications)
      .mockRejectedValueOnce(new Error('BD caída'))
      .mockResolvedValueOnce(1);

    await notify([
      { userId: 'bruno', type: 'request_rejected', message: 'x' },
      { userId: 'carla', type: 'request_rejected', message: 'x' },
    ]);

    expect(publish).toHaveBeenCalledTimes(1);
    expect(vi.mocked(publish).mock.calls[0]![0]).toEqual(['carla']);
    consoleError.mockRestore();
  });
});

// Tarea #764: enlaces de los avisos de la verificación de identidad (US-01.5 y US-11.06), que no
// van de ninguna reserva. Generado con asistencia de IA – revisado por Alex, 14/12/2026
describe('enlace de los avisos de la verificación de identidad', () => {
  it.each([
    ['verification_requested', '/admin/verificaciones'],
    ['verification_approved', '/perfil'],
    ['verification_rejected', '/perfil'],
  ] as const)('%s lleva a %s', async (type, link) => {
    vi.mocked(insertNotifications).mockResolvedValue([
      {
        id: 'n1',
        userId: 'irene',
        type,
        message: 'x',
        read: false,
        createdAt,
        reservationId: null,
        reservation: null,
      },
    ]);
    vi.mocked(countUnreadNotifications).mockResolvedValue(1);

    await notify([{ userId: 'irene', type, message: 'x' }]);

    expect(publish).toHaveBeenCalledWith(['irene'], 'notificacion.nueva', {
      unreadCount: 1,
      notification: expect.objectContaining({ type, link }),
    });
  });
});
